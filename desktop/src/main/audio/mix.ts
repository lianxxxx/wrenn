// Mixes music, a voiceover and sound effects into a finished (silent) MP4 with one ffmpeg
// command. The command itself is built in mixGraph.ts (a plain function the tests check).

import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { rename, rm } from 'fs/promises'

import { getFfmpegPath } from '../render/render'
import { buildMixArgs, type MixArgsOptions } from './mixGraph'

export type MixOptions = Omit<MixArgsOptions, 'outFile'> & {
  /** The silent MP4. It is replaced by the version with sound. */
  videoFile: string
  signal?: AbortSignal
}

const MIX_TIME_LIMIT_MS = 2 * 60 * 1000

// Runs ffmpeg and resolves with its log. Rejects if it fails or the signal aborts.
export function runFfmpeg(args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let log = ''
    ffmpeg.stderr.on('data', (chunk) => (log = (log + String(chunk)).slice(-8000)))

    const onAbort = (): void => {
      ffmpeg.kill('SIGKILL')
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    // Safety net: mixing takes seconds, so if ffmpeg is still going after this, it's stuck
    let tooLong = false
    const timer = setTimeout(() => {
      tooLong = true
      ffmpeg.kill('SIGKILL')
    }, MIX_TIME_LIMIT_MS)

    ffmpeg.on('error', reject)
    ffmpeg.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) reject(abortError())
      else if (tooLong) reject(new Error(`ffmpeg took too long to mix the sound\n${log}`))
      else if (code === 0) resolve(log)
      else reject(new Error(`ffmpeg exited with code ${code}\n${log}`))
    })
  })
}

function abortError(): Error {
  const error = new Error('Sound mix cancelled')
  error.name = 'AbortError'
  return error
}

// The real length of a video file, read from ffmpeg's info ("Duration: 00:00:15.00").
// Returns undefined if ffmpeg doesn't say.
export async function videoDuration(file: string): Promise<number | undefined> {
  // ffmpeg with only an input "fails" (no output given) but still prints the info we need
  const log = await new Promise<string>((resolve) => {
    const ffmpeg = spawn(getFfmpegPath(), ['-hide_banner', '-i', file], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true
    })
    let text = ''
    ffmpeg.stderr.on('data', (chunk) => (text += String(chunk)))
    ffmpeg.on('error', () => resolve(''))
    ffmpeg.on('close', () => resolve(text))
  })
  const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log)
  if (!m) return undefined
  const seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  return seconds > 0 ? seconds : undefined
}

// Adds the sound. Does nothing when there's no music, voice or effects (the video stays silent).
// Returns true if sound was added.
export async function mixSound(o: MixOptions): Promise<boolean> {
  const tempFile = o.videoFile.replace(/\.mp4$/i, '') + '.sound.mp4'
  const args = buildMixArgs({ ...o, outFile: tempFile })
  if (!args) return false

  try {
    await runFfmpeg(args, o.signal)
    // Swap the silent video for the one with sound (rename replaces the old file)
    await rename(tempFile, o.videoFile)
    return true
  } catch (error) {
    // Only delete the new file if the silent one is still there, so one video always survives
    if (existsSync(o.videoFile)) await rm(tempFile, { force: true }).catch(() => {})
    throw error
  }
}
