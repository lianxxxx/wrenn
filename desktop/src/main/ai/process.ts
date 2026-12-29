// Runs Claude Code or Codex as a background program for a video job, and wraps it in the
// AiRun shape (types.ts) that jobs/ uses for every AI.

import { spawn } from 'child_process'

import { SHOWREEL_REVIEW_PROMPT } from './review'
import { stopTree } from './shell'
import type { AiRun, AiRunEnd, AiRunOptions, CommandHelper } from './types'

// Starts the helper's command line in the job folder. Windows needs a shell because npm installs
// the tools as "claude.cmd" / "codex.cmd". The helper builds the line from fixed text and our own
// model list (no user input), so the shell line is safe.
// The AI prints JSON lines, which we only use to show what it's doing (helper.activity).
export function startCommand(helper: CommandHelper, exe: string, options: AiRunOptions): AiRun {
  const line = options.review ? helper.reviewCommand(exe, options.model, options.showreel ? SHOWREEL_REVIEW_PROMPT : undefined) : helper.runCommand(exe, options.model)
  const child = spawn(line, { cwd: options.dir, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

  let buffer = ''
  let modelMissing = false
  child.stdout?.on('data', (chunk) => {
    buffer += String(chunk)
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const text of lines) {
      const activity = helper.activity(text)
      if (activity) options.onActivity(activity)
      if (helper.modelMissing?.(text)) modelMissing = true
    }
  })

  let log = ''
  child.stderr?.on('data', (chunk) => (log = (log + String(chunk)).slice(-2000)))

  let running = true
  const ended = new Promise<AiRunEnd>((resolve) => {
    child.on('close', (code) => {
      running = false
      resolve({ code, log, modelMissing })
    })
    child.on('error', (error) => {
      running = false
      resolve({ code: null, log: String(error) })
    })
  })

  return {
    ended,
    isRunning: () => running,
    // Waits until it's stopped, so quitting right after a cancel can't leave the AI running
    stop: () => {
      if (running && child.pid) stopTree(child)
    }
  }
}
