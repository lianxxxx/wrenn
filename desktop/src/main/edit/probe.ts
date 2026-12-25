// Edit my video: runs ffmpeg to read a video, find its pauses, and make the look stills.

import { spawn } from 'child_process'
import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

import type { EditProbe } from '../../preload'
import { getFfmpegPath } from '../render/render'
import { hdrFilter, LOOKS, stillArgs } from './filters'
import { hasNoLength, parseHdr, parseProbe, parseSilences, parseVideoFormat, playsInChromium, type Segment, type VideoProbe } from './parse'

export type FfmpegRun = {
  /** Abort to stop ffmpeg (it's killed, and the promise rejects with an AbortError) */
  signal?: AbortSignal
  /** Each piece ffmpeg writes on stdout (the -progress lines) */
  onStdout?: (text: string) => void
  /** Resolve with the log even when ffmpeg exits with an error ("ffmpeg -i file" always does) */
  allowFail?: boolean
  /** Put what ffmpeg writes on stdout in the log too (its help pages go there) */
  stdoutInLog?: boolean
}

export function abortError(): Error {
  const error = new Error('Edit cancelled')
  error.name = 'AbortError'
  return error
}

/** Runs ffmpeg and resolves with the end of its log (stderr). */
export function runFfmpeg(args: string[], { signal, onStdout, allowFail = false, stdoutInLog = false }: FfmpegRun = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let log = ''
    // silencedetect prints one line per pause, so keep plenty
    ffmpeg.stderr.on('data', (chunk) => (log = (log + String(chunk)).slice(-200_000)))
    ffmpeg.stdout.on('data', (chunk) => {
      if (stdoutInLog) log += String(chunk)
      onStdout?.(String(chunk))
    })

    const onAbort = (): void => {
      ffmpeg.kill('SIGKILL')
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    ffmpeg.on('error', reject)
    ffmpeg.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) reject(abortError())
      else if (code === 0 || allowFail) resolve(log)
      else reject(new Error(`ffmpeg exited with code ${code}\n${log.slice(-4000)}`))
    })
  })
}

// The HDR step needs ffmpeg's zscale filter. If this computer's ffmpeg doesn't have it, HDR
// videos are saved without the step (a bit flat) instead of failing.
let zscale: Promise<boolean> | undefined
function hasZscale(): Promise<boolean> {
  zscale ??= runFfmpeg(['-hide_banner', '-h', 'filter=zscale'], { allowFail: true, stdoutInLog: true }).then((log) => /Filter zscale/.test(log))
  return zscale
}

// Reads the whole file without decoding it (fast) to find out how long it is. 0 when it can't.
async function measureLength(file: string, signal?: AbortSignal): Promise<number> {
  let seconds = 0
  let text = ''
  await runFfmpeg(['-hide_banner', '-nostats', '-v', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-progress', 'pipe:1', '-f', 'null', '-'], {
    signal,
    allowFail: true,
    onStdout: (chunk) => {
      text += chunk
      for (const m of text.matchAll(/out_time_us=(\d+)\r?\n/g)) seconds = Number(m[1]) / 1_000_000
      // Keep only the line still being written
      text = text.slice(text.lastIndexOf('\n') + 1)
    }
  })
  return seconds
}

/** Length, size and sound of a video. Throws a plain message when it isn't a video Wrenn can read. */
export async function probeVideo(file: string, signal?: AbortSignal): Promise<VideoProbe> {
  const log = await runFfmpeg(['-hide_banner', '-i', file], { signal, allowFail: true })
  const probe = parseProbe(log, hasNoLength(log) ? await measureLength(file, signal) : 0)
  if (!probe) throw new Error("Wrenn can't read this video. Try an MP4, MOV or WebM file.")
  if (probe.hdr && !(await hasZscale())) delete probe.hdr
  return probe
}

/** Can the capture window play this video as it is? False too when ffmpeg can't read it. */
export async function playsAsIs(file: string): Promise<boolean> {
  return playsInChromium(parseVideoFormat(await runFfmpeg(['-hide_banner', '-i', file], { allowFail: true })))
}

// Bigger or faster than this only makes converting slow: Wrenn's own videos are 1920 px at 30 fps.
// Screen recordings keep a bit more, so small text stays sharp when a scene zooms in. HDR clips
// come from the camera, and their colors are the slowest step, so those get the video's own size.
const MAX_SIDE = 2560
const MAX_SIDE_HDR = 1920
const MAX_FPS = 30

/**
 * A video Wrenn's capture window can play: the file itself when it's already 8-bit H.264,
 * otherwise an H.264 MP4 made from it at output (with the same BT.709 color tags as render.ts).
 * maxSeconds: only this much of the start is needed. onProgress: how much is converted, 0 to 1
 * (never called when the file doesn't say how long it is). Returns the file to use.
 */
export async function playableVideo(
  input: string,
  output: string,
  o: { maxSeconds?: number; signal?: AbortSignal; onProgress?: (part: number) => void } = {}
): Promise<string> {
  const log = await runFfmpeg(['-hide_banner', '-i', input], { signal: o.signal, allowFail: true })
  if (playsInChromium(parseVideoFormat(log))) return input
  const seconds = Math.min(parseProbe(log)?.duration ?? 0, o.maxSeconds ?? Infinity)
  const hdr = parseHdr(log)
  const toNormalColor = hdr && (await hasZscale()) ? `${hdrFilter(hdr)},` : ''
  const fps = Number(/Stream #\d+:\d+.*?: Video: .*?([\d.]+) fps/.exec(log)?.[1] ?? 0)
  const slower = fps > MAX_FPS + 1 ? `fps=${MAX_FPS},` : ''
  // Smaller comes first, so the steps after it have less to work on. H.264 needs even sides.
  const shrink = `min(1,${hdr ? MAX_SIDE_HDR : MAX_SIDE}/max(iw,ih))`
  const smaller = `scale=w='trunc(iw*${shrink}/2)*2':h='trunc(ih*${shrink}/2)*2',`
  await runFfmpeg(
    [
      '-hide_banner', '-nostats', '-v', 'error', '-y', '-progress', 'pipe:1',
      '-i', input,
      ...(o.maxSeconds ? ['-t', String(o.maxSeconds)] : []),
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
      // Same colors as render.ts: BT.709, labelled, so the picture looks the same everywhere
      '-vf', `${slower}${smaller}${toNormalColor}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      output
    ],
    {
      signal: o.signal,
      onStdout: (text) => {
        const time = [...text.matchAll(/out_time_us=(\d+)/g)].at(-1)
        if (time && seconds > 0) o.onProgress?.(Math.min(1, Number(time[1]) / 1_000_000 / seconds))
      }
    }
  )
  return output
}

// What counts as a pause: quieter than -35 dB for at least 0.6 seconds
const SILENCE = 'silencedetect=noise=-35dB:d=0.6'

/** The quiet bits in the video's sound */
export async function findPauses(file: string, duration: number, signal?: AbortSignal): Promise<Segment[]> {
  const log = await runFfmpeg(['-hide_banner', '-nostats', '-i', file, '-vn', '-af', SILENCE, '-f', 'null', '-'], { signal })
  return parseSilences(log, duration)
}

/** Reads the video and makes a small still of each look, from a frame a quarter of the way in. */
export async function probeWithLooks(file: string): Promise<EditProbe> {
  const probe = await probeVideo(file)
  const dir = await mkdtemp(join(tmpdir(), 'wrenn-looks-'))
  try {
    const outputs = LOOKS.map((look) => ({ id: look.id, file: join(dir, `${look.id}.jpg`) }))
    await runFfmpeg(stillArgs(file, probe.duration * 0.25, outputs, probe.hdr))
    const looks = await Promise.all(
      outputs.map(async (o) => ({ id: o.id, still: `data:image/jpeg;base64,${(await readFile(o.file)).toString('base64')}` }))
    )
    return { ...probe, looks }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
