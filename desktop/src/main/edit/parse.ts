// Edit my video: reads what ffmpeg prints, and turns found pauses into a cut list.
// Plain functions only (no Electron, no ffmpeg run), so the tests can call them directly.

import type { SizeId } from '../../preload'

export type VideoProbe = {
  /** Seconds */
  duration: number
  /** Width and height as the video plays (a phone video filmed upright is taller than wide) */
  width: number
  height: number
  hasAudio: boolean
  /** Set for HDR videos (many iPhone clips): how their brightness is stored */
  hdr?: Hdr
}

/** The two kinds of HDR, by ffmpeg's name: HLG (iPhone) and PQ (HDR10) */
export type Hdr = 'arib-std-b67' | 'smpte2084'

/** A quiet bit, or a piece to keep, in seconds from the start */
export type Segment = { start: number; end: number }

// Sound kept on each side of a pause, so the first and last sound of a word isn't clipped
export const PAD = 0.15
// A pause that's shorter than this after the padding is left alone: cutting it would only jolt
const MIN_CUT = 0.1
// Sound shorter than this between two pauses is a click or a breath, not talking
const MIN_SOUND = 0.25

// Round to milliseconds, so 4 - 0.15 is 3.85 and not 3.8499999999999996
const ms = (n: number): number => Math.round(n * 1000) / 1000

/** The length in seconds, from ffmpeg's "Duration: 00:00:15.03". Undefined when it doesn't say. */
export function parseDuration(log: string): number | undefined {
  const time = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log)
  return time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : undefined
}

/**
 * Length, size and sound of a video, from the text "ffmpeg -i file" prints.
 * Null when ffmpeg found no picture (not a video, or a broken file).
 * measured: the length in seconds, for a file that doesn't say it (see hasNoLength).
 */
export function parseProbe(log: string, measured = 0): VideoProbe | null {
  const video = /Stream #\d+:\d+.*?: Video: .*?\b(\d{2,5})x(\d{2,5})\b/.exec(log)
  if (!video) return null
  const duration = parseDuration(log) ?? measured
  if (!(duration > 0)) return null

  let width = Number(video[1])
  let height = Number(video[2])
  // Phones save upright videos lying down, with a note to turn them. ffmpeg turns them when
  // it reads them, so the real picture has width and height swapped.
  const rotation = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(log)
  if (rotation && Math.abs(Math.round(Number(rotation[1]))) % 180 === 90) [width, height] = [height, width]

  const hdr = parseHdr(log)
  return { duration, width, height, hasAudio: /Stream #\d+:\d+.*?: Audio:/.test(log), ...(hdr ? { hdr } : {}) }
}

/** Screen recordings made in a browser (WebM) often don't have their length in the file */
export function hasNoLength(log: string): boolean {
  return /Duration: N\/A/.test(log)
}

/** The kind of HDR from "ffmpeg -i", like "yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67)". Undefined for normal video. */
export function parseHdr(log: string): Hdr | undefined {
  return /Stream #\d+:\d+.*?: Video: .*?\bbt2020nc\/bt2020\/(arib-std-b67|smpte2084)\b/.exec(log)?.[1] as Hdr | undefined
}

/**
 * The picture's codec and pixel format from "ffmpeg -i" (like "h264" and "yuv420p").
 * Null when there's no picture.
 */
export function parseVideoFormat(log: string): { codec: string; pixelFormat: string } | null {
  const m = /Stream #\d+:\d+.*?: Video: (\w+)[^,\n]*, (\w+)/.exec(log)
  return m ? { codec: m[1], pixelFormat: m[2] } : null
}

/** Chromium (Wrenn's capture window) plays 8-bit H.264 everywhere. HEVC (iPhone), ProRes or
 *  10-bit video may show as a black box, so those are made into H.264 first. */
export function playsInChromium(format: { codec: string; pixelFormat: string } | null): boolean {
  return format?.codec === 'h264' && (format.pixelFormat === 'yuv420p' || format.pixelFormat === 'yuvj420p')
}

/** The quiet bits ffmpeg's silencedetect found. A pause still going at the end runs to the end. */
export function parseSilences(log: string, duration: number): Segment[] {
  const silences: Segment[] = []
  let start: number | null = null
  for (const line of log.split(/\r?\n/)) {
    const s = /silence_start: (-?[\d.]+)/.exec(line)
    if (s) start = Math.max(0, Number(s[1]))
    const e = /silence_end: (-?[\d.]+)/.exec(line)
    if (e && start !== null) {
      silences.push({ start, end: Math.min(duration, Number(e[1])) })
      start = null
    }
  }
  if (start !== null && start < duration) silences.push({ start, end: duration })
  return silences.sort((a, b) => a.start - b.start)
}

/**
 * The pieces to keep: everything except the pauses, with a little padding left on each side.
 * Always keeps something: if nothing is left (all quiet), the whole video is kept.
 */
export function keepSegments(silences: Segment[], duration: number): Segment[] {
  // Join pauses with only a tiny sound between them
  const merged: Segment[] = []
  for (const s of [...silences].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1]
    if (last && s.start - last.end < MIN_SOUND) last.end = Math.max(last.end, s.end)
    else merged.push({ ...s })
  }

  // Make each pause smaller by the padding (not at the very start or end: nothing to protect there)
  const cuts = merged
    .map((s) => ({
      start: s.start <= 0 ? 0 : ms(s.start + PAD),
      end: s.end >= duration ? duration : ms(s.end - PAD)
    }))
    .filter((s) => s.end - s.start >= MIN_CUT)

  const keep: Segment[] = []
  let at = 0
  for (const cut of cuts) {
    if (cut.start > at) keep.push({ start: at, end: cut.start })
    at = Math.max(at, cut.end)
  }
  if (at < duration) keep.push({ start: at, end: duration })

  return keep.length > 0 ? keep : [{ start: 0, end: duration }]
}

/** How long the video is after the cuts */
export function totalLength(segments: Segment[]): number {
  return segments.reduce((sum, s) => sum + (s.end - s.start), 0)
}

// Width / height of each size
const RATIOS: Record<SizeId, number> = { reels: 1080 / 1920, feed: 1080 / 1350, square: 1, youtube: 1920 / 1080 }

/**
 * The library size closest to a video kept as it is (the Done screen uses it for the frame shape).
 * Wide videos are YouTube, near-square ones Square, tall ones Reels or Feed.
 */
export function nearestSize(width: number, height: number): SizeId {
  const ratio = width / height
  if (ratio > 1.15) return 'youtube'
  if (ratio >= 1 / 1.15) return 'square'
  return Math.abs(Math.log(ratio / RATIOS.reels)) < Math.abs(Math.log(ratio / RATIOS.feed)) ? 'reels' : 'feed'
}
