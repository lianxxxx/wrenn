// Small command-line helpers that both AI helpers (claude.ts, codex.ts) use.

import { exec, execFile, spawn, spawnSync, type ChildProcess, type SpawnOptions } from 'child_process'
import { existsSync } from 'fs'
import { homedir } from 'os'
import { join, posix } from 'path'

export const isWindows = process.platform === 'win32'
export const isMac = process.platform === 'darwin'

// ---------------------------------------------------------------------------
// Mac
// ---------------------------------------------------------------------------

// Where Mac tools usually live: the official installers (Claude Code and Codex both use
// ~/.local/bin), Homebrew on Apple chips, Homebrew on Intel and the official Node installer,
// and a common folder for npm's global installs.
function macToolDirs(home: string): string[] {
  return [posix.join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', posix.join(home, '.npm-global', 'bin')]
}

// The full paths to check for a tool on a Mac, in order
export function macToolCandidates(name: string, home: string): string[] {
  return macToolDirs(home).map((dir) => posix.join(dir, name))
}

// An app opened from Finder gets a short PATH (/usr/bin:/bin:...), not the one from the
// user's terminal. This adds the usual tool folders to the end, so "which claude" finds it,
// and so Claude Code or Codex from npm can find "node".
export function withMacToolDirs(pathValue: string, home: string): string {
  const parts = pathValue.split(':').filter(Boolean)
  for (const dir of macToolDirs(home)) if (!parts.includes(dir)) parts.push(dir)
  return parts.join(':')
}

// Call once when the app starts. Does nothing outside a Mac.
export function fixMacPath(): void {
  if (isMac) process.env.PATH = withMacToolDirs(process.env.PATH ?? '', homedir())
}

// Windows looks for "claude" in the current folder before the PATH. For a video job that's the job
// folder, where the AI writes files: a "claude.cmd" in there would run in place of the real one.
// This Windows setting turns that off, for Wrenn and every program it starts.
// Call once when the app starts. Other systems never look in the current folder.
export function onlyRunFromPath(): void {
  if (isWindows) process.env.NoDefaultCurrentDirectoryInExePath = '1'
}

// The first Mac install spot that has the tool, as a quoted full path, or null.
// Same shape as the Windows lookups ("claude" or a quoted full path).
export function findOnMac(name: string): string | null {
  const found = macToolCandidates(name, homedir()).find((file) => existsSync(file))
  return found ? `"${found}"` : null
}

// "/full/path" in quotes -> /full/path. The lookups quote full paths for command lines,
// but running a program directly (no shell) needs the bare path.
export function unquote(command: string): string {
  return command.replace(/^"(.*)"$/, '$1')
}

// Wraps text in single quotes for the Mac shell, so spaces and quotes in it stay plain text
export function shellQuote(text: string): string {
  return `'${text.replace(/'/g, "'\\''")}'`
}

// Text as an AppleScript string, with its quotes and backslashes escaped
export function appleScriptString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

// The osascript arguments that open a new Terminal window and run command in it
export function macTerminalArgs(command: string): string[] {
  return ['-e', 'tell application "Terminal"', '-e', 'activate', '-e', `do script ${appleScriptString(command)}`, '-e', 'end tell']
}

// Opens Terminal with command running in it. Sign in needs a real terminal: the tool may ask
// the user to paste a code there if the browser can't hand the login back.
// command is built from fixed text and paths we found ourselves, never from what the user typed.
export function openInMacTerminal(command: string): void {
  spawn('osascript', macTerminalArgs(command), { detached: true, stdio: 'ignore' }).unref()
}

// Runs a command and resolves with what it printed. Never throws: a failure resolves
// with ok: false. Windows needs a shell because npm installs the tools as "claude.cmd" / "codex.cmd".
// There we build the line ourselves: every part is fixed text (no user input), and
// passing a list of args together with a shell is deprecated in Node.
// out is stdout, err is stderr (some tools print their answer there).
export function run(
  command: string,
  args: string[],
  options: { timeoutMs?: number; cwd?: string } = {}
): Promise<{ ok: boolean; out: string; err: string }> {
  const timeout = options.timeoutMs ?? 15000
  return new Promise((resolve) => {
    const done = (error: Error | null, stdout: string | Buffer, stderr: string | Buffer): void =>
      resolve({ ok: !error, out: String(stdout).trim(), err: String(stderr).trim() })
    if (isWindows) {
      exec([command, ...args].join(' '), { timeout, cwd: options.cwd, windowsHide: true }, done)
    } else {
      execFile(unquote(command), args, { timeout, cwd: options.cwd, windowsHide: true }, done)
    }
  })
}

// Windows PowerShell's usual spot, so it works even if the PATH is odd. Falls back to the name.
export function powershellPath(): string {
  const full = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return existsSync(full) ? full : 'powershell.exe'
}

// Stops a program. On Windows it runs inside a shell or starts its own helpers, so stop the whole
// tree. Waits for taskkill to finish (it takes a moment), so nothing is left running after a quit.
export function stopTree(child: ChildProcess): void {
  if (isWindows && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 })
  } else {
    child.kill()
  }
}

// A slow connection can take a while, but not forever
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000

// Runs an official installer hidden in the background (no black window) and resolves true if it
// exited fine. label is only for the log. env adds settings for the installer (fixed text only).
export function runHiddenInstaller(
  label: string,
  windowsCommand: string,
  macLinuxCommand: string,
  env: Record<string, string> = {}
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const options: SpawnOptions = { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }
    const child: ChildProcess = isWindows
      ? spawn(
          powershellPath(),
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', windowsCommand],
          options
        )
      : spawn('/bin/bash', ['-c', macLinuxCommand], options)

    // Keep the end of what it printed, only for the log (the screens get plain words)
    let output = ''
    const keep = (chunk: Buffer): void => {
      output = (output + chunk.toString()).slice(-4000)
    }
    child.stdout?.on('data', keep)
    child.stderr?.on('data', keep)

    const timer = setTimeout(() => stopTree(child), INSTALL_TIMEOUT_MS)
    child.on('error', (error) => {
      clearTimeout(timer)
      console.error(`${label} install could not start:`, error)
      resolve(false)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) console.error(`${label} install failed (exit ${code}):\n${output}`)
      resolve(code === 0)
    })
  })
}

// Reads lines of JSON safely: returns the parsed object, or undefined for anything else
export function parseJsonLine(line: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(line)
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}
