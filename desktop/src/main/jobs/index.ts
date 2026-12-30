// Video jobs: everything between "Generate" and a finished MP4.
//
// 1. startJob makes a job folder (template + the user's files + brief.json).
//    Recordings the capture window can't play (iPhone .mov) are converted first.
// 2. It runs the user's own Claude Code in the background in that folder ("make my video"),
//    so the user only clicks: no window, no typing ("No prompts. Just render.").
// 3. Every 2 seconds we look for done.json, which Claude Code writes when it's finished.
//    With the look check on (Settings): Wrenn takes still pictures of the scene, and the AI
//    runs once more to look at them and fix what looks bad (see checkTheLook below).
// 4. Then we render scene/index.html to an MP4, add music and sound effects (audio/),
//    add it to the library and tell the screen.
//
// Each step has its own file in this folder. This one starts, cancels and cleans up jobs.

import { powerSaveBlocker, type WebContents } from 'electron'
import { existsSync } from 'fs'
import { rm } from 'fs/promises'
import { extname, join } from 'path'

import { helperFor } from '../ai'
import { DISK_FULL, isDiskFull } from '../diskFull'
import { outputDir } from '../library'
import { deleteOldFolders } from '../oldFolders'
import { getSettings } from '../settings'
import { expectedTimes } from '../timings'

import { VIDEO_EXTS, POLL_MS, type RunningJob, jobs, send, finish, soundKind } from './job'
import { jobsDir, newJobId, convertRecordings, makeJobFolder } from './folder'
import { checkRequest } from './request'
import { listenToTalk } from './talk'
import { openClaudeConsole, runAi, stopAi } from './aiRun'
import { checkForDone } from './finish'
import { chooseIdea } from './ideasFirst'
import { usesShowreelBrief } from './showreelBrief'

// Between real updates, send the time left again every second so it keeps counting down
const TICK_MS = 1000

// A job id looks like "1762500000000-a1b2c3" (time + short random part)
const JOB_ID = /^\d{13}-[0-9a-f]{6}$/

export async function startJob(sender: WebContents, input: unknown): Promise<{ jobId: string }> {
  const request = await checkRequest(input)
  // Throws a plain message if the videos folder can't be used, before the AI does any work
  outputDir()

  // The AI and model the user picked in Settings
  const settings = await getSettings()
  const helper = helperFor(settings.ai)

  // Check the AI is ready before making any folders. Someone can switch to ChatGPT in Settings
  // and never finish setting it up, so say where to fix it.
  const notReady = `Finish setting up ${helper.name} in Settings.`
  const exe = await helper.find()
  if (!exe) throw new Error(notReady)
  const problem = await helper.problem?.(exe)
  if (problem) throw new Error(problem)
  // Codex only: never run it without its sandbox. (Claude skips the full check to start fast.)
  if (helper.id === 'codex') {
    const status = await helper.check()
    if (!status.installed || !status.signedIn || status.sandboxMissing) throw new Error(notReady)
  }
  // The look check (Settings) needs a model that can see pictures. A free model that can't
  // skips it, so it doesn't spend the user's free requests on stills it can't look at.
  const lookCheck = settings.lookCheck && (await helper.lookCheckWorks(settings.model))

  const showreel = usesShowreelBrief(helper.id, request.templateId)

  const id = newJobId()
  const dir = join(jobsDir(), id)
  let copied: Awaited<ReturnType<typeof makeJobFolder>>
  try {
    copied = await makeJobFolder(request, dir, helper.id)
  } catch (error) {
    // Don't leave a half-made folder behind
    console.error('Could not make the job folder:', error)
    await rm(dir, { recursive: true, force: true })
    throw new Error(isDiskFull(error) ? DISK_FULL : "Wrenn couldn't get your files ready. Check they're still there and try again.")
  }

  const job: RunningJob = {
    id,
    dir,
    size: request.size,
    brandName: request.brandName,
    music: request.music,
    vibe: request.vibe,
    duration: Number(request.length),
    ownSongFile: copied.ownSongFile,
    voice: request.voice ?? 'none',
    ownVoiceFile: copied.ownVoiceFile,
    aiVoice: request.aiVoice,
    voiceSubtitles: request.voiceSubtitles,
    talk:
      copied.talkFile && request.subtitles
        ? {
            file: copied.talkFile,
            kind: VIDEO_EXTS.includes(extname(copied.talkFile).toLowerCase()) ? 'video' : 'audio',
            subtitles: request.subtitles
          }
        : undefined,
    toConvert: copied.toConvert,
    sender,
    abort: new AbortController(),
    busy: false,
    length: request.length,
    times: await expectedTimes(request.length, soundKind(request.music), helper.id, lookCheck, request.voice === 'ai', showreel),
    startedAt: Date.now(),
    awake: powerSaveBlocker.start('prevent-app-suspension'),
    part: 'claude',
    partStartedAt: Date.now(),
    partTimes: {},
    helper,
    model: settings.model,
    lookCheck,
    showreel,
    ideasFirst: showreel && settings.ideasFirst,
    watermark: settings.watermark
  }
  jobs.set(id, job)

  // Recordings to convert, "Talk + subtitles", or 3 ideas first: answer right away, then do the slow part
  // (convert, write down the talk, the first time also download the speech model, the ideas), and only
  // then start the AI
  if (job.talk || job.toConvert.length > 0 || job.ideasFirst) {
    void (async () => {
      try {
        await convertRecordings(job)
        if (job.talk) await listenToTalk(job, request)
        if (job.ideasFirst) await chooseIdea(job)
        if (job.abort.signal.aborted || !jobs.has(id)) return
        // The time estimate starts now: it doesn't know about the part before the AI
        job.startedAt = Date.now()
        job.partStartedAt = job.startedAt
        await startAiAndWatch(job)
      } catch (error) {
        if (job.abort.signal.aborted || !jobs.has(id)) return
        console.error(`Could not get the files ready for job ${id}:`, error)
        const message = isDiskFull(error)
          ? DISK_FULL
          : error instanceof Error && error.message.startsWith('Wrenn ')
            ? error.message
            : job.talk
              ? "Wrenn couldn't write down your talk. Try again, or try another file."
              : "Wrenn couldn't start your video. Try making it again."
        send(job, { stage: 'failed', message })
        finish(job)
        // Like a job whose AI couldn't start: don't leave the folder behind
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      }
    })()
    return { jobId: id }
  }

  try {
    await startAiAndWatch(job)
  } catch (error) {
    // The AI couldn't start: don't leave the folder behind
    finish(job)
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
  return { jobId: id }
}

// Starts the AI, then checks for done.json every 2 seconds and ticks the time left every second
async function startAiAndWatch(job: RunningJob): Promise<void> {
  await runAi(job)
  if (job.abort.signal.aborted) return
  job.timer = setInterval(() => void checkForDone(job), POLL_MS)
  send(job, { stage: 'waiting-for-claude', message: 'Getting started' })
  job.ticker = setInterval(() => {
    if (job.lastEvent) send(job, job.lastEvent)
  }, TICK_MS)
}

// Opens Claude Code in the job folder again (for example if the user closed the window)
export async function openClaudeInJob(jobId: unknown): Promise<void> {
  if (typeof jobId !== 'string' || !JOB_ID.test(jobId)) throw new Error("Wrenn can't find that video job.")
  const dir = jobs.get(jobId)?.dir ?? join(jobsDir(), jobId)
  if (!existsSync(dir)) throw new Error("Wrenn can't find that video job.")
  await openClaudeConsole(dir)
}

export { pickIdea } from './ideasFirst'

export function cancelJob(jobId: unknown): void {
  if (typeof jobId !== 'string') return
  const job = jobs.get(jobId)
  if (!job) return
  job.abort.abort()
  stopAi(job)
  finish(job)
  send(job, { stage: 'cancelled' })
}

// Is a video being made right now?
export function anyJobRunning(): boolean {
  return jobs.size > 0
}

// Deletes job folders older than a week (the videos themselves stay in Videos\Wrenn).
// Only folders named like a job id, and never one that's running. Errors are ignored.
export function cleanOldJobs(): Promise<void> {
  return deleteOldFolders(jobsDir(), (name) => JOB_ID.test(name) && !jobs.has(name))
}

// When the app quits: stop every Claude Code, timer and render. The job folders stay on disk.
export function stopAllJobs(): void {
  for (const job of jobs.values()) {
    job.abort.abort()
    stopAi(job)
    if (job.timer) clearInterval(job.timer)
    if (job.ticker) clearInterval(job.ticker)
  }
  jobs.clear()
}
