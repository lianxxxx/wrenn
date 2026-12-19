// Runs Claude Code or Codex as a background program for a video job, and wraps it in the
// AiRun shape (types.ts) that jobs.ts uses for every AI.

import { spawn, spawnSync } from 'child_process'

import { isWindows } from './shell'
import type { AiRun, AiRunEnd, AiRunOptions, CommandHelper } from './types'

// Starts the helper's command line in the job folder. Windows needs a shell because npm installs
// the tools as "claude.cmd" / "codex.cmd". The helper builds the line from fixed text and our own
// model list (no user input), so the shell line is safe.
// The AI prints JSON lines, which we only use to show what it's doing (helper.activity).
export function startCommand(helper: CommandHelper, exe: string, options: AiRunOptions): AiRun {
  const line = options.review ? helper.reviewCommand(exe, options.model) : helper.runCommand(exe, options.model)
  const child = spawn(line, { cwd: options.dir, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

  let buffer = ''
  child.stdout?.on('data', (chunk) => {
    buffer += String(chunk)
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const text of lines) {
      const activity = helper.activity(text)
      if (activity) options.onActivity(activity)
    }
  })

  let log = ''
  child.stderr?.on('data', (chunk) => (log = (log + String(chunk)).slice(-2000)))

  let running = true
  const ended = new Promise<AiRunEnd>((resolve) => {
    child.on('close', (code) => {
      running = false
      resolve({ code, log })
    })
    child.on('error', (error) => {
      running = false
      resolve({ code: null, log: String(error) })
    })
  })

  return {
    ended,
    isRunning: () => running,
    // On Windows it runs inside a shell, so stop the whole tree. Waits for taskkill to finish
    // (it takes a moment), so quitting right after a cancel can't leave the AI running.
    stop: () => {
      if (!running || !child.pid) return
      if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 })
      else child.kill()
    }
  }
}
