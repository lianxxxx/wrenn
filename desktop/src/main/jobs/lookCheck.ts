// The look check: the AI looks at still pictures of its own video and fixes what looks bad.

import { cp, rm } from 'fs/promises'
import { join } from 'path'

import { renderStills } from '../render/render'
import { sleep } from '../sleep'
import { stillTimes } from '../stillTimes'

import { POLL_MS, type RunningJob, send } from './job'
import { type DoneFile, stopAi, readDone, waitForAiToStop } from './aiRun'
import { cleanIdea } from './ideas'
import { takeLookPictures } from './lookPictures'

// The look check's second AI run gets less time. If it's slower, the first version is rendered.
const REVIEW_TIME_LIMIT_MS = 8 * 60 * 1000
// The v2 brief: a round may rebuild a whole scene, so it gets longer
const ROUND_TIME_LIMIT_MS = 15 * 60 * 1000
const MAX_ROUNDS = 3

// Runs the AI again with a review prompt (ai/review.ts). It looks at the pictures in review/, edits
// the scene and writes done.json again. Resolves with that file only when it says ok: true.
// Undefined when it stops without one, says ok: false, or takes too long.
async function runReview(job: RunningJob): Promise<DoneFile | undefined> {
  const { helper } = job
  const exe = await helper.find()
  // Cancelled while Wrenn was getting ready: never start an AI that nobody will stop
  if (!exe || job.abort.signal.aborted) return undefined

  // Nobody shows its steps: the screen already says "Checking how it looks"
  const run = helper.start(exe, { dir: job.dir, model: job.model, review: true, showreel: job.showreel, onActivity: () => undefined })
  job.ai = run
  let exitedAt: number | undefined
  void run.ended.then(() => {
    exitedAt = Date.now()
    if (job.ai === run) job.ai = undefined
  })

  const startedAt = Date.now()
  for (;;) {
    await sleep(POLL_MS)
    if (job.abort.signal.aborted) return undefined
    const done = await readDone(job)
    if (done) {
      await waitForAiToStop(job)
      return done.ok === true ? done : undefined
    }
    // Stopped without done.json (a moment's grace, like the first run)
    if (exitedAt !== undefined && Date.now() - exitedAt > POLL_MS + 500) return undefined
    if (Date.now() - startedAt > (job.showreel ? ROUND_TIME_LIMIT_MS : REVIEW_TIME_LIMIT_MS)) {
      console.error(`The look check took too long for job ${job.id}, using the version from before it`)
      stopAi(job)
      return undefined
    }
  }
}

// Puts back the scene from before the look check
export async function restoreFirstVersion(job: RunningJob): Promise<void> {
  if (!job.firstVersion) return
  const sceneDir = join(job.dir, 'scene')
  await rm(sceneDir, { recursive: true, force: true })
  await cp(job.firstVersion, sceneDir, { recursive: true })
  job.firstVersion = undefined
}

// The look check: still pictures of the first version, then one more AI run that looks at them
// and fixes what looks bad. It never costs the user their video: if anything goes wrong,
// the first version is put back and rendered as it was. Only a cancel stops the job here.
export async function checkTheLook(job: RunningJob): Promise<void> {
  if (job.showreel) return lookingRounds(job)
  job.lookChecked = true
  send(job, { stage: 'checking-look', message: 'Checking how it looks' })
  const sceneDir = join(job.dir, 'scene')
  const backup = join(job.dir, 'scene-first-version')
  try {
    await waitForAiToStop(job)
    if (job.abort.signal.aborted) return
    await cp(sceneDir, backup, { recursive: true })
    job.firstVersion = backup
    await renderStills({
      sceneDir,
      times: stillTimes(job.duration),
      outDir: join(job.dir, 'review'),
      signal: job.abort.signal
    })
    // The AI writes done.json again when it's finished
    await rm(join(job.dir, 'done.json'), { force: true })
    if (await runReview(job)) return
    if (job.abort.signal.aborted) return
    console.warn(`The look check didn't finish for job ${job.id}, rendering the first version`)
  } catch (error) {
    if (job.abort.signal.aborted) return
    console.warn(`The look check failed for job ${job.id}, rendering the first version:`, error)
  }
  await restoreFirstVersion(job)
}

// The v2 brief's look check: up to 3 rounds of pictures, one hard question, and fixes. It stops
// early when the AI says nothing serious is left. job.firstVersion is always the last version that
// opened, so a round that breaks the scene never costs the user their video.
async function lookingRounds(job: RunningJob): Promise<void> {
  job.lookChecked = true
  send(job, { stage: 'checking-look', message: 'Checking how it looks' })
  try {
    await waitForAiToStop(job)
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      if (job.abort.signal.aborted) return
      const opens = await takeLookPictures(job, round === MAX_ROUNDS)
      if (opens) await keepVersion(job)
      // The AI writes done.json again when it's finished
      await rm(join(job.dir, 'done.json'), { force: true })
      const done = await runReview(job)
      if (job.abort.signal.aborted) return
      if (!done) {
        console.warn(`Looking round ${round} didn't finish for job ${job.id}, using the last good version`)
        return await restoreFirstVersion(job)
      }
      job.idea = cleanIdea(done.idea) || job.idea
      if (opens && done.serious === false) break
    }
    // Does the last version still open? One picture is enough to know
    await renderStills({ sceneDir: join(job.dir, 'scene'), times: [job.duration / 2], outDir: join(job.dir, 'review'), signal: job.abort.signal })
  } catch (error) {
    if (job.abort.signal.aborted) return
    console.warn(`The look check failed for job ${job.id}, using the last good version:`, error)
    await restoreFirstVersion(job)
  }
}

async function keepVersion(job: RunningJob): Promise<void> {
  const copy = join(job.dir, 'scene-last-good')
  // If copying fails, the scene as it is now (it just opened) is better than half a copy
  job.firstVersion = undefined
  await rm(copy, { recursive: true, force: true })
  await cp(join(job.dir, 'scene'), copy, { recursive: true })
  job.firstVersion = copy
}
