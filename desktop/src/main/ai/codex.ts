// The ChatGPT helper: runs the user's own Codex CLI (OpenAI's coding helper, signed in with
// their ChatGPT account). Same jobs as claude.ts. Wrenn never reads Codex's login files:
// it only asks Codex itself, and passes "installed / version / signed in" to the screens.
//
// Checked by hand on 2026-12-04 (Windows 11, codex-cli 0.154.0):
// - Install: OpenAI's PowerShell installer (https://chatgpt.com/codex/install.ps1) puts Codex in
//   %LOCALAPPDATA%\Programs\OpenAI\Codex\bin\codex.exe (no admin). Its only questions ("Start Codex
//   now?", "Uninstall the npm one?") answer "no" by themselves when CODEX_NON_INTERACTIVE=1 or the
//   input is redirected, so it runs hidden. (Read from the script; not run here, because this
//   laptop already has Codex from npm.)
// - Signed in: `codex login status` prints "Logged in using ChatGPT", or
//   "Logged in using an API key - sk-...", or "Not logged in".
// - Sandbox: `--ignore-user-config` also drops the user's own `[windows] sandbox` setting, and then
//   Codex can't run anything (read-only, every command "blocked by policy"). So the run command sets
//   `-c windows.sandbox=unelevated`: the sandbox that needs no admin rights. With it, a write in the
//   job folder worked and a write to the home folder got "Access is denied".
//   Probe: `codex sandbox -c windows.sandbox=unelevated -- cmd /c echo ok` prints "ok" (under 2s).
// - Progress: `codex exec --json` prints one JSON event per line. Steps come as
//   {"type":"item.started","item":{"type":"command_execution",...}} (shell commands: listing and
//   reading files) and {"type":"item.started","item":{"type":"file_change",...}} (writing files).

import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

import type { AiStatus, InstallResult } from '../../preload'
import { findOnMac, isMac, isWindows, openInMacTerminal, parseJsonLine, run, runHiddenInstaller, unquote } from './shell'
import { REVIEW_PROMPT } from './review'
import { startCommand } from './process'
import type { CommandHelper } from './types'

// Codex's Windows sandbox that works without admin rights. Fixed text, used on every command
// that runs Codex's tools, because the user's own config is ignored.
const SANDBOX = '-c windows.sandbox=unelevated'

// Where OpenAI's own installer puts Codex on Windows
function installedPath(): string {
  return join(process.env.LOCALAPPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Local'), 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe')
}

// Where is Codex? First the PATH (npm installs "codex.cmd"), then the installer's spot.
// Returns a command ready for a command line ("codex", or a quoted full path), or null.
export async function findCodex(): Promise<string | null> {
  const lookup = await run(isWindows ? 'where' : 'which', ['codex'])
  if (lookup.ok && lookup.out) return 'codex'

  if (isWindows && existsSync(installedPath())) return `"${installedPath()}"`

  // OpenAI's Mac installer puts it in ~/.local/bin (read from its install.sh on 2026-12-19)
  if (isMac) return findOnMac('codex')

  return null
}

// Reads what `codex login status` printed. An API key counts as signed in, but the screens
// say so, because then the user pays per use instead of using their ChatGPT plan.
export function parseLoginStatus(out: string): { signedIn: boolean; apiKey: boolean } {
  // Only a line that starts with it counts, so a warning that mentions it can't fool us
  const line = out.split(/\r?\n/).find((text) => /^\s*Logged in using/i.test(text))
  if (!line) return { signedIn: false, apiKey: false }
  return { signedIn: true, apiKey: /API key/i.test(line) }
}

// Once the sandbox worked on this computer, it keeps working: don't test it on every check
let sandboxOk = false

// Can Codex's sandbox run here? Runs a harmless "echo ok" inside it, in an empty temp folder.
// Only on Windows for now (Wrenn is Windows first).
async function sandboxWorks(codex: string): Promise<boolean> {
  if (sandboxOk || !isWindows) return true
  let folder: string
  try {
    folder = await mkdtemp(join(tmpdir(), 'wrenn-sandbox-'))
  } catch {
    // Can't even make a temp folder: count the sandbox as missing (the safe answer)
    return false
  }
  try {
    const probe = await run(codex, ['sandbox', SANDBOX, '--', 'cmd', '/c', 'echo', 'ok'], { cwd: folder, timeoutMs: 15000 })
    sandboxOk = probe.ok && probe.out.split(/\r?\n/).some((line) => line.trim() === 'ok')
    if (!sandboxOk) console.error('Codex sandbox check failed:', probe.out, probe.err)
    return sandboxOk
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined)
  }
}

export async function checkCodex(): Promise<AiStatus> {
  const codex = await findCodex()
  if (!codex) return { installed: false, signedIn: false }

  const version = await run(codex, ['--version'])
  if (!version.ok) return { installed: false, signedIn: false }
  // "codex-cli 0.154.0" -> "0.154.0"
  const number = version.out.split(/\s+/).pop()

  // Uses no tokens. Some versions print this on stderr, so read both.
  const login = await run(codex, ['login', 'status'])
  const { signedIn, apiKey } = parseLoginStatus(`${login.out}\n${login.err}`)

  const status: AiStatus = { installed: true, signedIn, version: number }
  if (apiKey) status.apiKey = true
  // Without its sandbox, Codex could write anywhere: Wrenn won't run it then
  if (signedIn && !(await sandboxWorks(codex))) status.sandboxMissing = true
  return status
}

// The Windows command line for Sign in. Same pattern as Claude's (see claude.ts): `codex` comes
// from findCodex, never from the user, and the outer quotes keep a full path's own quotes.
export function codexSignInCommand(codex: string): string {
  return `/c start "Sign in to ChatGPT" cmd /k "${codex} login"`
}

// Opens Codex's own sign-in in a new window. Codex opens the browser and the user signs in
// with their ChatGPT account there. The window stays visible on purpose, like Claude's:
// if the browser can't hand the login back, Codex shows what to do in that window.
export async function openCodexSignIn(): Promise<void> {
  const codex = await findCodex()
  if (!codex) return

  if (isWindows) {
    spawn('cmd.exe', [codexSignInCommand(codex)], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: true
    }).unref()
  } else if (isMac) {
    openInMacTerminal(`${codex} login`)
  } else {
    spawn(unquote(codex), ['login'], { detached: true, stdio: 'ignore' }).unref()
  }
}

// OpenAI's official installers, from https://github.com/openai/codex (README).
// Fixed text only: nothing the user typed goes into these commands.
const INSTALL_WINDOWS = 'irm https://chatgpt.com/codex/install.ps1 | iex'
const INSTALL_MAC_LINUX = 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'

// The screens show an "Open the install guide" link under this message
const INSTALL_FAILED = "Couldn't install Codex. Check your internet connection and try again, or follow OpenAI's guide."

// One install at a time, shared by Setup and Settings (same as Claude's)
let installing: Promise<InstallResult> | null = null

export function installCodex(): Promise<InstallResult> {
  if (!installing) {
    installing = runInstaller().finally(() => {
      installing = null
    })
  }
  return installing
}

async function runInstaller(): Promise<InstallResult> {
  if (await findCodex()) return { ok: true }

  // CODEX_NON_INTERACTIVE: the installer skips its yes/no questions instead of waiting forever
  const exitedOk = await runHiddenInstaller('Codex', INSTALL_WINDOWS, INSTALL_MAC_LINUX, { CODEX_NON_INTERACTIVE: '1' })
  if (!exitedOk) return { ok: false, message: INSTALL_FAILED }

  if (!(await findCodex())) {
    return { ok: false, message: "Codex installed, but Wrenn can't find it yet. Close Wrenn and open it again." }
  }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Running a video job
// ---------------------------------------------------------------------------

// Codex reads AGENTS.md in the job folder (jobs/ writes it, same text as CLAUDE.md)
const PROMPT = 'Read AGENTS.md first, all of it. Then make my video.'

// The background command for a video job. jobs/ starts it inside the job folder, so "--cd ."
// is the job folder. What each part is for:
//   --sandbox workspace-write   Codex may only write inside the job folder
//   --ignore-user-config        skip the user's ~/.codex/config.toml (their MCP servers, other providers...)
//   --ignore-rules              skip the user's own command rules too
//   --skip-git-repo-check       the job folder isn't a git project
//   --ephemeral                 don't keep a session file for every video
//   --json                      one event per line, for the progress screen
//   -c windows.sandbox=...      the sandbox that needs no admin (the user's own setting is ignored)
// Never --dangerously-*, never --add-dir. model comes from our own list (shared/models.ts).
// prompt is one of our own fixed lines (PROMPT or a review prompt), never user text.
function command(codex: string, model: string, prompt: string): string {
  return `${codex} exec --cd . --sandbox workspace-write --skip-git-repo-check --ignore-user-config --ignore-rules --ephemeral --json ${SANDBOX} -m ${model} "${prompt}"`
}

function runCommand(codex: string, model: string): string {
  return command(codex, model, PROMPT)
}

// The look check run (see review.ts): same sandbox. The stills are in the job folder,
// which the sandbox already lets Codex read.
function reviewCommand(codex: string, model: string, prompt = REVIEW_PROMPT): string {
  return command(codex, model, prompt)
}

// A shell command that writes a file. On Windows, Codex often writes its scenes with
// PowerShell (Set-Content, Out-File...) instead of a file_change, so we look at the command.
// A ">" only counts when it sends output into a file with a known extension, and isn't
// part of "2>nul", "=>" (code) or "->", so searches and error hiding stay "looking".
const WRITES_FILE =
  /Set-Content|Add-Content|Out-File|New-Item|WriteAllText|WriteAllBytes|apply_patch|(?<![\d=>-])>\s*["']?[\w.\\/-]+\.(?:json|html?|js|css|txt|md)\b/i

// Codex's steps, in plain words for the progress screen. Shell commands are mostly how it lists
// and reads files, unless the command writes one; file changes are its writes.
function activity(line: string): string | undefined {
  const event = parseJsonLine(line) as { type?: unknown; item?: { type?: unknown; command?: unknown } } | undefined
  if (event?.type !== 'item.started') return undefined
  if (event.item?.type === 'command_execution') {
    const command = typeof event.item.command === 'string' ? event.item.command : ''
    return WRITES_FILE.test(command) ? 'Building your scenes' : 'Looking at your files'
  }
  if (event.item?.type === 'file_change') return 'Building your scenes'
  return undefined
}

export const codex: CommandHelper = {
  id: 'codex',
  name: 'ChatGPT',
  toolName: 'Codex',
  find: findCodex,
  check: checkCodex,
  install: installCodex,
  openSignIn: openCodexSignIn,
  runCommand,
  reviewCommand,
  activity,
  start: (exe, options) => startCommand(codex, exe, options),
  lookCheckWorks: async () => true,
  // Codex has no minimum version check (see the spec), so an old Codex is one of the likely fixes
  stoppedMessage:
    "ChatGPT stopped before your video was ready. Check you're still signed in and that Codex is up to date, then try again."
}
