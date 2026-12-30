// The pictures on the waiting screen: real frames of the video while it's being made.
// While the AI builds, Wrenn opens the scene every now and then and takes one picture. A half
// written scene often doesn't open: then there's just no picture. Nothing here can stop a job.

import type { NativeImage } from 'electron'
import { statSync } from 'fs'
import { stat } from 'fs/promises'
import { join } from 'path'

import { peekScene } from '../render/render'
import { type RunningJob, jobs } from './job'

const EVERY_MS = 25_000
// The AI just wrote to the page: wait until it's whole
const QUIET_MS = 4000
// Different moments, so the pictures tell the story: the middle first, then around it
const MOMENTS = [0.5, 0.2, 0.75, 0.35, 0.9, 0.1, 0.62]

/** Sends one frame to the waiting screen */
export function sendPicture(job: RunningJob, picture: NativeImage, seconds: number): void {
  if (job.abort.signal.aborted || job.sender.isDestroyed()) return
  const src = `data:image/jpeg;base64,${picture.resize({ height: 640 }).toJPEG(75).toString('base64')}`
  job.sender.send('job-picture', { jobId: job.id, seconds, src })
}

/** Takes a picture now and then for as long as the AI is working */
export function watchTheScene(job: RunningJob): void {
  const page = join(job.dir, 'scene', 'index.html')
  // Wrenn's own starting page is not worth a picture
  let seen = statSync(page, { throwIfNoEntry: false })?.mtimeMs ?? 0
  let taken = 0
  let looking = false
  const timer = setInterval(async () => {
    if (jobs.get(job.id) !== job || job.abort.signal.aborted) return clearInterval(timer)
    // Only while the AI works: at other times Wrenn takes its own pictures or renders
    if (looking || !job.ai) return
    looking = true
    try {
      const { mtimeMs } = await stat(page)
      if (mtimeMs === seen || Date.now() - mtimeMs < QUIET_MS) return
      const seconds = MOMENTS[taken % MOMENTS.length] * job.duration
      const picture = await peekScene(join(job.dir, 'scene'), seconds, job.abort.signal)
      if (!picture || !job.ai) return
      seen = mtimeMs
      taken++
      sendPicture(job, picture, seconds)
    } catch {
      // No picture this time
    } finally {
      looking = false
    }
  }, EVERY_MS)
  timer.unref()
}
