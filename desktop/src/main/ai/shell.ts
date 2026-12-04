// Small command-line helpers that both AI helpers (claude.ts, codex.ts) use.

import { exec, execFile, spawn, spawnSync, type ChildProcess, type SpawnOptions } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

export const isWindows = process.platform === 'win32'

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
      execFile(command, args, { timeout, cwd: options.cwd, windowsHide: true }, done)
    }
  })
}

// Windows PowerShell's usual spot, so it works even if the PATH is odd. Falls back to the name.
export function powershellPath(): string {
  const full = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return existsSync(full) ? full : 'powershell.exe'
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

    // On Windows the installer starts its own helpers, so stop the whole tree (like jobs.ts does)
    const timer = setTimeout(() => {
      if (isWindows && child.pid) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 })
      } else {
        child.kill()
      }
    }, INSTALL_TIMEOUT_MS)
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
