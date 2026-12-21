// Launch pack: pictures to share a finished video, made from the video itself with ffmpeg.
//   readme.gif / readme.webp: a short loop for a GitHub README (WebP is smaller and sharper)
//   og-image.png: 1200x630, the picture link previews show (Open Graph)
//   product-hunt.png: 1270x760, a Product Hunt gallery image
// Nothing is added on top: no text, no frames. A tall video sits in the middle of the wide
// images, over a blurred copy of itself, so there are no empty bars.
// No Electron in here (ffmpeg's path is passed in), so the tests can run it without a window.

import { spawn } from 'child_process'
import { randomBytes } from 'crypto'
import { mkdir, rename, rm, stat } from 'fs/promises'
import { join } from 'path'

export const LAUNCH_FILES = ['readme.gif', 'readme.webp', 'og-image.png', 'product-hunt.png'] as const

const FAILED = "Couldn't make the launch pack from this video."
// One ffmpeg step never takes longer than this (a 6 second loop takes a few seconds)
const RUN_TIMEOUT_MS = 120_000
// The loop: this long at most, this many frames a second, and fits in this box
const CLIP_SECONDS = 6
const FPS = 15
const LOOP_BOX = 640
// GitHub shows images up to 10 MB in a README. Past this, the loop is made again smaller.
const MAX_LOOP_BYTES = 10 * 1024 * 1024
const IMAGES = [
  { file: 'og-image.png', width: 1200, height: 630 },
  { file: 'product-hunt.png', width: 1270, height: 760 }
]

// Which part of the video loops: up to 6 seconds from the middle, never the last second
// (where the Wrenn mark shows on videos that have it)
export function clipWindow(duration: number): { start: number; length: number } {
  const usable = duration > 2 ? duration - 1 : duration
  const length = Math.min(CLIP_SECONDS, usable)
  return { start: Math.max(0, (usable - length) / 2), length }
}

type Job = { file: string; args: string[] }

function loopArgs(input: string, start: number, length: number, box: number, fps: number): string[] {
  return ['-y', '-ss', start.toFixed(2), '-t', length.toFixed(2), '-i', input, '-an']
    .concat(['-vf', `fps=${fps},scale=w=${box}:h=${box}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`])
}

function gifJob(input: string, out: string, start: number, length: number, box = LOOP_BOX, fps = FPS): Job {
  // GIFs have only 256 colors. palettegen picks the best 256 from this clip, and paletteuse
  // uses them, so gradients don't turn into ugly bands.
  const fit = `fps=${fps},scale=w=${box}:h=${box}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`
  return {
    file: out,
    args: ['-y', '-ss', start.toFixed(2), '-t', length.toFixed(2), '-i', input, '-an']
      .concat(['-filter_complex', `${fit},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`])
      .concat(['-loop', '0', out])
  }
}

function webpJob(input: string, out: string, start: number, length: number, box = LOOP_BOX, fps = FPS): Job {
  return {
    file: out,
    args: loopArgs(input, start, length, box, fps).concat(['-c:v', 'libwebp_anim', '-quality', '75', '-loop', '0', out])
  }
}

function imageJob(input: string, out: string, time: number, width: number, height: number): Job {
  // Background: the frame filling the whole image, blurred and a little darker.
  // On top: the whole frame, as big as fits, in the middle.
  const graph =
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=24:2,eq=brightness=-0.06[bg];` +
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2`
  return { file: out, args: ['-y', '-ss', time.toFixed(2), '-i', input, '-frames:v', '1', '-filter_complex', graph, out] }
}

// Every ffmpeg command for the pack, in order
export function launchPackJobs(input: string, folder: string, duration: number): Job[] {
  const { start, length } = clipWindow(duration)
  // The pictures use a frame from the middle of the loop
  const still = start + length / 2
  return [
    gifJob(input, join(folder, 'readme.gif'), start, length),
    webpJob(input, join(folder, 'readme.webp'), start, length),
    ...IMAGES.map((img) => imageJob(input, join(folder, img.file), still, img.width, img.height))
  ]
}

// Runs ffmpeg, resolves with what it printed. Rejects if it fails, or if it takes longer than
// timeoutMs (then it's stopped: a stuck ffmpeg must never leave "Making launch pack..." forever).
function run(ffmpeg: string, args: string[], allowFail = false, timeoutMs = RUN_TIMEOUT_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', ...args], { windowsHide: true })
    let log = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`ffmpeg took longer than ${timeoutMs / 1000} seconds`))
    }, timeoutMs)
    child.stderr.on('data', (chunk) => (log = (log + chunk.toString()).slice(-4000)))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0 || allowFail) resolve(log)
      else reject(new Error(`ffmpeg exited with code ${code}\n${log}`))
    })
  })
}

// How long the video is, from ffmpeg's "Duration: 00:00:15.03"
async function durationOf(ffmpeg: string, file: string): Promise<number | undefined> {
  const info = await run(ffmpeg, ['-i', file], true, 30_000)
  const match = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(info)
  if (!match) return undefined
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  return seconds > 0 ? seconds : undefined
}

// Makes the pack in folder. Throws a plain message.
// It's made in a new folder next to it first, and only swapped in when every file worked,
// so a failed try never deletes a pack that's already there or leaves half a pack behind.
export async function makeLaunchPack(video: string, folder: string, ffmpeg: string): Promise<void> {
  const duration = await durationOf(ffmpeg, video).catch(() => undefined)
  if (!duration) throw new Error(FAILED)
  const temp = `${folder}.part-${randomBytes(3).toString('hex')}`
  try {
    await mkdir(temp, { recursive: true })
    for (const job of launchPackJobs(video, temp, duration)) await run(ffmpeg, job.args)
    // Too big for a README: make the loops again, smaller and with fewer frames
    const { start, length } = clipWindow(duration)
    for (const [file, make] of [
      ['readme.gif', gifJob],
      ['readme.webp', webpJob]
    ] as const) {
      const out = join(temp, file)
      if ((await stat(out)).size > MAX_LOOP_BYTES) await run(ffmpeg, make(video, out, start, length, 400, 10).args)
    }
    // Every file worked: now the new pack takes the old one's place
    await rm(folder, { recursive: true, force: true })
    await rename(temp, folder)
  } catch (error) {
    console.error('Launch pack failed:', error)
    await rm(temp, { recursive: true, force: true }).catch(() => {})
    throw new Error(FAILED)
  }
}
