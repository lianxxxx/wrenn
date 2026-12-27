// The Claude helper: finds the user's own Claude Code and asks it if they're signed in.
// Wrenn never reads the user's Claude login files: it only asks Claude Code itself,
// and only passes "installed / version / signed in" to the screens (no email, no account info).

import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

import type { AiStatus, InstallResult } from '../../preload'
import { findOnMac, isMac, isWindows, openInMacTerminal, parseJsonLine, run, runHiddenInstaller, unquote } from './shell'
import { REVIEW_PROMPT } from './review'
import { startCommand } from './process'
import type { CommandHelper } from './types'

// Where is Claude Code? First the PATH, then the native installer's usual spot
// (on a Mac also Homebrew's and npm's folders).
// Returns a command ready for a command line ("claude", or a quoted full path), or null.
export async function findClaude(): Promise<string | null> {
  const lookup = await run(isWindows ? 'where' : 'which', ['claude'])
  if (lookup.ok && lookup.out) return 'claude'

  const native = join(homedir(), '.local', 'bin', isWindows ? 'claude.exe' : 'claude')
  if (existsSync(native)) return `"${native}"`

  if (isMac) return findOnMac('claude')

  return null
}

export async function checkClaude(): Promise<AiStatus> {
  const claude = await findClaude()
  if (!claude) return { installed: false, signedIn: false }

  const version = await run(claude, ['--version'])
  if (!version.ok) return { installed: false, signedIn: false }

  // Prints JSON like { "loggedIn": true, ... } and uses no tokens
  const auth = await run(claude, ['auth', 'status'])
  const signedIn = parseJsonLine(auth.out)?.loggedIn === true

  // "2.1.319 (Claude Code)" -> "2.1.319"
  return { installed: true, signedIn, version: version.out.split(' ')[0] }
}

// The Windows command line for Sign in. `claude` comes from findClaude ("claude" or a quoted
// full path), never from the user. The extra quotes around everything after /k make cmd keep
// the path's own quotes, even when the user name has brackets or an & in it.
export function signInCommand(claude: string): string {
  return `/c start "Sign in to Claude" cmd /k "${claude} auth login"`
}

// Opens Claude Code's own sign-in in a new window. Claude Code then opens the browser,
// and the user signs in there themselves. Wrenn just checks again until it says yes.
export async function openClaudeSignIn(): Promise<void> {
  const claude = await findClaude()
  if (!claude) return

  if (isWindows) {
    // "start" opens a new console window, so the user sees Claude Code's own messages.
    // We keep it visible on purpose: if the browser can't hand the login back on its own,
    // Claude Code asks the user to paste a code into this window, and a hidden window
    // would leave them stuck. The screens warn that a black window opens (SIGN_IN_NOTE).
    // We build the command line ourselves (windowsVerbatimArguments): otherwise Node turns
    // the quotes around a full path into \" and cmd can't find Claude Code.
    spawn('cmd.exe', [signInCommand(claude)], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: true
    }).unref()
  } else if (isMac) {
    // A new Terminal window, for the same reason as the Windows one above
    openInMacTerminal(`${claude} auth login`)
  } else {
    spawn(unquote(claude), ['auth', 'login'], { detached: true, stdio: 'ignore' }).unref()
  }
}

// Anthropic's official installers, from https://code.claude.com/docs/en/setup (native install).
// Fixed text only: nothing the user typed goes into these commands.
const INSTALL_WINDOWS = 'irm https://claude.ai/install.ps1 | iex'
const INSTALL_MAC_LINUX = 'curl -fsSL https://claude.ai/install.sh | bash'

const INSTALL_FAILED = "Couldn't install Claude Code. Check your internet connection and try again."

// The install that's running right now, if any. Setup and Settings both get this same one,
// so clicking twice (or on two screens) never starts two installers at once.
let installing: Promise<InstallResult> | null = null

// Installs Claude Code with Anthropic's own installer, hidden in the background (no black window).
// It goes into the user's home folder (on Windows %USERPROFILE%\.local\bin\claude.exe),
// so it needs no admin rights. findClaude already looks there, so Wrenn finds it right after,
// even though Wrenn's own PATH doesn't know about the new folder until Wrenn restarts.
export function installClaude(): Promise<InstallResult> {
  if (!installing) {
    installing = runInstaller().finally(() => {
      installing = null
    })
  }
  return installing
}

async function runInstaller(): Promise<InstallResult> {
  // Already there? Nothing to do.
  if (await findClaude()) return { ok: true }

  const exitedOk = await runHiddenInstaller('Claude Code', INSTALL_WINDOWS, INSTALL_MAC_LINUX)
  if (!exitedOk) return { ok: false, message: INSTALL_FAILED }

  // The installer said it worked. Make sure Wrenn can really find it now.
  if (!(await findClaude())) {
    return { ok: false, message: "Claude Code installed, but Wrenn can't find it yet. Close Wrenn and open it again." }
  }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Running a video job
// ---------------------------------------------------------------------------

// The one line Wrenn gives Claude Code. The template's CLAUDE.md in the job folder does the rest.
const PROMPT = 'make my video'
// Only file tools, and only inside the job folder (Claude Code's working directory)
const TOOLS = 'Read,Write,Edit,Glob,Grep'
// Never these, even if the user's own Claude Code settings allow them: a video needs no commands
// and no internet, and words inside a screenshot or a website could try to talk the AI into it
const NEVER = 'Bash,PowerShell,WebFetch,WebSearch'

// The background command for a video job. Windows needs a shell because npm installs
// Claude Code as "claude.cmd". Every part is fixed text or from our own model list
// (no user input), so building the line ourselves is safe.
// --strict-mcp-config: skip the user's own MCP servers (other apps Claude Code is connected to).
// prompt is one of our own fixed lines (PROMPT or REVIEW_PROMPT), never user text.
function command(claude: string, model: string, prompt: string): string {
  return `${claude} -p "${prompt}" --permission-mode acceptEdits --allowedTools "${TOOLS}" --disallowedTools "${NEVER}" --strict-mcp-config --max-turns 80 --output-format stream-json --verbose --model ${model}`
}

function runCommand(claude: string, model: string): string {
  return command(claude, model, PROMPT)
}

// The look check run (see review.ts): same tools and limits. Read already opens PNGs.
function reviewCommand(claude: string, model: string): string {
  return command(claude, model, REVIEW_PROMPT)
}

// What Claude Code is doing, in plain words for the progress screen
function activityFor(tool: string): string | undefined {
  if (tool === 'Read' || tool === 'Glob' || tool === 'Grep') return 'Looking at your files'
  if (tool === 'Write' || tool === 'Edit') return 'Building your scenes'
  return undefined
}

// Claude Code streams one JSON message per line. Its tool calls ("tool_use") tell us what it's doing.
function activity(line: string): string | undefined {
  const msg = parseJsonLine(line) as { type?: unknown; message?: { content?: unknown } } | undefined
  const parts = msg?.message?.content
  if (msg?.type !== 'assistant' || !Array.isArray(parts)) return undefined
  let found: string | undefined
  for (const part of parts) {
    // The last tool call in the message wins
    const next = part?.type === 'tool_use' ? activityFor(String(part.name)) : undefined
    if (next) found = next
  }
  return found
}

export const claude: CommandHelper = {
  id: 'claude',
  name: 'Claude',
  toolName: 'Claude Code',
  find: findClaude,
  check: checkClaude,
  install: installClaude,
  openSignIn: openClaudeSignIn,
  runCommand,
  reviewCommand,
  activity,
  start: (exe, options) => startCommand(claude, exe, options),
  lookCheckWorks: async () => true,
  stoppedMessage: "Claude stopped before your video was ready. Check you're still signed in, then try again."
}
