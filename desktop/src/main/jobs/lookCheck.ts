// The look check: the AI looks at still pictures of its own video and fixes what looks bad.

import { cp, rm } from 'fs/promises'
import { join } from 'path'

import { renderStills } from '../render/render'
import { sleep } from '../sleep'
import { stillTimes } from '../stillTimes'

import { POLL_MS, type RunningJob, send } from './job'
import { stopAi, readDone, waitForAiToStop } from './aiRun'

// The look check's second AI run gets less time. If it's slower, the first version is rendered.
const REVIEW_TIME_LIMIT_MS = 8 * 60 * 1000

// Runs the AI a second time with the review prompt (ai/review.ts). It looks at the stills in
// review/, edits the scene and writes done.json again. Resolves true only for a done.json
// with ok: true. False when it stops without one, says ok: false, or takes too long.
async function runReview(job: RunningJob): Promise<boolean> {
  const { helper } = job
  const exe = await helper.find()
  if (!exe) return false

  // Nobody shows its steps: the screen already says "Checking how it looks"
  const run = helper.start(exe, { dir: job.dir, model: job.model, review: true, onActivity: () => undefined })
  job.ai = run
  let exitedAt: number | undefined
  void run.ended.then(() => {
    exitedAt = Date.now()
    if (job.ai === run) job.ai = undefined
  })

  const startedAt = Date.now()
  for (;;) {
    await sleep(POLL_MS)
    if (job.abort.signal.aborted) return false
    const done = await readDone(job)
    if (done) {
      await waitForAiToStop(job)
      return done.ok === true
    }
    // Stopped without done.json (a moment's grace, like the first run)
    if (exitedAt !== undefined && Date.now() - exitedAt > POLL_MS + 500) return false
    if (Date.now() - startedAt > REVIEW_TIME_LIMIT_MS) {
      console.error(`The look check took too long for job ${job.id}, rendering the first version`)
      stopAi(job)
      return false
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
