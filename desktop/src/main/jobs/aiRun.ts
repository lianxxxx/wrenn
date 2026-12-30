// Running the user's AI in the job folder, and waiting for its done.json.

import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { readFile } from 'fs/promises'
import { join } from 'path'

import { parseAiJson } from '../aiJson'
import { findClaude } from '../ai/claude'
import { CLAUDE_FALLBACK_MODEL } from '../../shared/models'
import type { AiHelper, AiRunEnd } from '../ai/types'
import { isMac, isWindows, openInMacTerminal, shellQuote } from '../ai/shell'
import { sleep } from '../sleep'

import { POLL_MS, type RunningJob, jobs, send, finish } from './job'

// How long the AI may work on one video before Wrenn calls it stuck. The v2 brief asks for more.
const AI_TIME_LIMIT_MS = 20 * 60 * 1000
const SHOWREEL_TIME_LIMIT_MS = 35 * 60 * 1000

// After done.json shows up, how long the AI gets to finish on its own before Wrenn stops it
const AI_EXIT_WAIT_MS = 15_000

// The command that starts Claude Code, or a plain error the screen can show
async function requireClaude(): Promise<string> {
  const claude = await findClaude()
  if (!claude) throw new Error("Wrenn can't find Claude Code on this computer. Run setup again.")
  return claude
}

// Opens a new, visible console window in the job folder with Claude Code running.
export async function openClaudeConsole(jobDir: string): Promise<void> {
  const claude = await requireClaude()

  if (isWindows) {
    // "start" opens a new console window. We build the command line ourselves
    // (windowsVerbatimArguments) so Node doesn't add its own quotes around the title.
    const command = `/c start "Wrenn: make your video" /D "${jobDir}" cmd /k ${claude}`
    spawn('cmd.exe', [command], {
      cwd: jobDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: true
    }).unref()
  } else if (isMac) {
    // Mac: a new Terminal window in the job folder with Claude Code running (not tried on a real Mac yet)
    openInMacTerminal(`cd ${shellQuote(jobDir)} && ${claude}`)
  } else {
    throw new Error('Opening Claude Code is only set up for Windows for now.')
  }
}

// Throws a plain message when this AI can't work yet. Someone can switch to ChatGPT in Settings
// and never finish setting it up, so it says where to fix it.
export async function readyHelper(helper: AiHelper): Promise<void> {
  const notReady = new Error(`Finish setting up ${helper.name} in Settings.`)
  const exe = await helper.find()
  if (!exe) throw notReady
  const problem = await helper.problem?.(exe)
  if (problem) throw new Error(problem)
  // Codex only: never run it without its sandbox. (Claude skips the full check to start fast.)
  if (helper.id === 'codex') {
    const status = await helper.check()
    if (!status.installed || !status.signedIn || status.sandboxMissing) throw notReady
  }
}

// Runs the user's AI (Claude Code, Codex or the free AI) in the job folder.
// What it's doing comes back as plain words for the progress screen.
export async function runAi(job: RunningJob): Promise<void> {
  const { helper } = job
  const exe = await helper.find()
  if (!exe) throw new Error(`Finish setting up ${helper.name} in Settings.`)
  // Cancelled while we looked for it: never start it
  if (job.abort.signal.aborted) return

  let lastActivity = ''
  const run = helper.start(exe, {
    dir: job.dir,
    model: job.model,
    review: false,
    onActivity: (activity) => {
      // Once rendering started, the AI's last steps must not move the screen back
      if (activity !== lastActivity && !job.busy && jobs.has(job.id)) {
        lastActivity = activity
        send(job, { stage: 'waiting-for-claude', message: activity })
      }
    }
  })
  job.ai = run

  // Time limit: if the AI is still going after that long, it's stuck. Stop it and say so.
  const tooLong = setTimeout(() => {
    if (!jobs.has(job.id) || job.busy) return
    stopAi(job)
    send(job, {
      stage: 'failed',
      message: `${helper.name} took too long, so Wrenn stopped it. Try again, maybe with fewer screenshots.`
    })
    finish(job)
  }, job.showreel ? SHOWREEL_TIME_LIMIT_MS : AI_TIME_LIMIT_MS)

  void run.ended.then((end) => {
    clearTimeout(tooLong)
    // Only if it's still this run: the look check may have started a second one by now
    if (job.ai === run) job.ai = undefined
    // The plan doesn't have Opus: make this video with Sonnet instead, and say so at the end
    if (jobs.has(job.id) && !job.busy && useOtherModel(job, end)) {
      void runAi(job).catch((error) => {
        if (!jobs.has(job.id)) return
        send(job, { stage: 'failed', message: error instanceof Error ? error.message : helper.stoppedMessage })
        finish(job)
      })
      return
    }
    // Give done.json a moment, then if it's still missing, the AI stopped without finishing
    setTimeout(() => {
      if (!jobs.has(job.id) || job.busy || existsSync(join(job.dir, 'done.json'))) return
      console.error(`${helper.toolName} stopped (code ${end.code}) for job ${job.id}:`, end.log)
      send(job, { stage: 'failed', message: end.message ?? helper.stoppedMessage })
      finish(job)
    }, POLL_MS + 500)
  })
}

// The plan doesn't have the picked model: Sonnet from now on. False when that isn't what happened.
function useOtherModel(job: RunningJob, end: AiRunEnd): boolean {
  if (!end.modelMissing || job.helper.id !== 'claude' || job.model === CLAUDE_FALLBACK_MODEL) return false
  job.model = CLAUDE_FALLBACK_MODEL
  job.modelNote = "Your Claude plan doesn't have Opus, so Wrenn used Sonnet."
  return true
}

// Runs the AI once more in the job folder, with another line (ai/review.ts): the look check, and
// "Three ideas first". Resolves with its new done.json, only when that says ok: true. Undefined
// when it stops without one, says ok: false, takes too long, or signal stops it.
export async function runAgain(job: RunningJob, prompt: string | undefined, limitMs: number, signal = job.abort.signal): Promise<DoneFile | undefined> {
  const { helper } = job
  const exe = await helper.find()
  // Cancelled while Wrenn was getting ready: never start an AI that nobody will stop
  if (!exe || signal.aborted) return undefined

  // Nobody shows its steps: the screen already says what is going on
  const run = helper.start(exe, { dir: job.dir, model: job.model, review: true, prompt, onActivity: () => undefined })
  job.ai = run
  let ended: { at: number; end: AiRunEnd } | undefined
  void run.ended.then((end) => {
    ended = { at: Date.now(), end }
    if (job.ai === run) job.ai = undefined
  })

  const startedAt = Date.now()
  for (;;) {
    await sleep(POLL_MS)
    if (signal.aborted) {
      stopAi(job)
      return undefined
    }
    const done = await readDone(job)
    if (done) {
      await waitForAiToStop(job)
      return done.ok === true ? done : undefined
    }
    if (ended && useOtherModel(job, ended.end)) return runAgain(job, prompt, limitMs, signal)
    // Stopped without done.json (a moment's grace, like the first run)
    if (ended && Date.now() - ended.at > POLL_MS + 500) return undefined
    if (Date.now() - startedAt > limitMs) {
      console.error(`The AI took too long for job ${job.id}, going on without this run`)
      stopAi(job)
      return undefined
    }
  }
}

// Stops the background AI (see AiRun in ai/types.ts)
export function stopAi(job: RunningJob): void {
  job.ai?.stop()
  job.ai = undefined
}

// Reads done.json. Returns undefined while it's missing or can't be read yet.
export type DoneFile = { ok?: unknown; reason?: unknown; idea?: unknown; serious?: unknown; scenes?: unknown }

export async function readDone(job: RunningJob): Promise<DoneFile | undefined> {
  try {
    return parseAiJson(await readFile(join(job.dir, 'done.json'))) as DoneFile
  } catch {
    return undefined
  }
}

// The AI may still be wrapping up after writing done.json. Give it a moment to stop on its own,
// then stop it, so two AI runs never work in the same folder at once.
export async function waitForAiToStop(job: RunningJob): Promise<void> {
  const run = job.ai
  if (!run || !run.isRunning()) return
  await Promise.race([run.ended, sleep(AI_EXIT_WAIT_MS)])
  if (job.ai === run) stopAi(job)
}
