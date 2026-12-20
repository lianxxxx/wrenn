// The editor's timeline ("Edit my video"): what the user cut, trimmed and placed.
// Plain values and functions only, so the screen, the main process and the tests all use it.
//
// Three tracks:
// - video: pieces of the user's video, played one after the other. Each piece is a part of
//   the file (start to end, in seconds of the file). Cutting something out = a gap between pieces.
// - voice: voiceover clips (uploaded or recorded), placed at a time on the timeline.
// - sound: music and sound effects, placed the same way.
// Plus text on screen: words shown from one time to another (times on the timeline).

/** A piece of the video file, from start to end (seconds in the file) */
export type VideoClip = { id: string; start: number; end: number }

export type AudioKind = 'voice' | 'music' | 'sfx'

/** A sound placed on the timeline: plays the file from start to end, beginning at "at" */
export type AudioClip = {
  id: string
  kind: AudioKind
  /** Real path on disk */
  file: string
  /** Shown on the clip */
  name: string
  /** Where it starts on the timeline (seconds) */
  at: number
  /** The part of the file that plays (seconds in the file) */
  start: number
  end: number
  /** How long the whole file is */
  length: number
}

/** Text on screen, from at to end (seconds on the timeline). Never in a corner. */
export type TextClip = {
  id: string
  text: string
  at: number
  end: number
  position: TextPosition
  style: 'plain' | 'box'
  color: string
}
export type TextPosition = 'top' | 'middle' | 'bottom'
export const TEXT_POSITIONS: TextPosition[] = ['top', 'middle', 'bottom']
export const MAX_TEXT_CLIPS = 30
export const MAX_TEXT_CHARS = 120

export type Timeline = {
  video: VideoClip[]
  voice: AudioClip[]
  sound: AudioClip[]
  /** 0 to 2 (1 = as the file is) */
  volume: { video: number; voice: number; sound: number }
  /** Music and effects go quieter while someone talks */
  duck: boolean
  /** Text on screen. Older saved edits don't have it. */
  text?: TextClip[]
}

/** Pieces shorter than this can't be made (by split or trim) */
export const MIN_CLIP = 0.1
export const MAX_VIDEO_CLIPS = 2000
export const MAX_AUDIO_CLIPS = 100
export const MAX_VOLUME = 2

// Round to milliseconds, so 4 - 0.15 is 3.85 and not 3.8499999999999996
const ms = (n: number): number => Math.round(n * 1000) / 1000
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

export function clipLength(c: { start: number; end: number }): number {
  return c.end - c.start
}

/** How long the edited video is */
export function timelineLength(video: VideoClip[]): number {
  return ms(video.reduce((sum, c) => sum + clipLength(c), 0))
}

/** Where each piece starts on the timeline */
export function clipStarts(video: VideoClip[]): number[] {
  const starts: number[] = []
  let at = 0
  for (const c of video) {
    starts.push(ms(at))
    at += clipLength(c)
  }
  return starts
}

/**
 * The piece under a time on the timeline: its index, how far into it, and that moment in the file.
 * The very end belongs to the last piece. Null when there are no pieces.
 */
export function locate(video: VideoClip[], t: number): { index: number; offset: number; source: number } | null {
  if (video.length === 0) return null
  let at = 0
  for (let i = 0; i < video.length; i++) {
    const len = clipLength(video[i])
    if (t < at + len || i === video.length - 1) {
      const offset = ms(clamp(t - at, 0, len))
      return { index: i, offset, source: ms(video[i].start + offset) }
    }
    at += len
  }
  return null
}

/** A moment in the file, inside piece "index", as a time on the timeline */
export function toTimeline(video: VideoClip[], index: number, source: number): number {
  const c = video[index]
  if (!c) return 0
  return ms(clipStarts(video)[index] + clamp(source - c.start, 0, clipLength(c)))
}

/** Split the piece under the playhead in two. Too close to an edge: nothing changes. */
export function splitVideo(video: VideoClip[], t: number, makeId: () => string): VideoClip[] {
  const at = locate(video, t)
  if (!at) return video
  const c = video[at.index]
  if (at.offset < MIN_CLIP || clipLength(c) - at.offset < MIN_CLIP) return video
  const cut = ms(c.start + at.offset)
  return [...video.slice(0, at.index), { ...c, end: cut }, { id: makeId(), start: cut, end: c.end }, ...video.slice(at.index + 1)]
}

/** Take a piece out. The last piece always stays (an empty video can't be saved). */
export function deleteClip(video: VideoClip[], id: string): VideoClip[] {
  if (video.length <= 1 || !video.some((c) => c.id === id)) return video
  return video.filter((c) => c.id !== id)
}

/** Drag one end of a piece by delta seconds. Stays inside the file and at least MIN_CLIP long. */
export function trimVideo(video: VideoClip[], id: string, edge: 'start' | 'end', delta: number, fileLength: number): VideoClip[] {
  return video.map((c) => {
    if (c.id !== id) return c
    if (edge === 'start') return { ...c, start: ms(clamp(c.start + delta, 0, c.end - MIN_CLIP)) }
    return { ...c, end: ms(clamp(c.end + delta, c.start + MIN_CLIP, fileLength)) }
  })
}

/** "Cut pauses": the parts to keep (from the main process) become the video track */
export function clipsFromKeep(keep: { start: number; end: number }[], makeId: () => string): VideoClip[] {
  return keep.map((s) => ({ id: makeId(), start: s.start, end: s.end }))
}

/**
 * Preview: the <video> plays the whole file, so at the end of a piece it jumps to the next one.
 * Called often while playing, with the piece it's in and the file's current time.
 */
export function playbackStep(video: VideoClip[], index: number, source: number): { index: number; seek?: number } | { ended: true } {
  const c = video[index]
  if (!c) return { ended: true }
  // Before the piece (it was just trimmed, or the player slipped back): go to its start
  if (source < c.start - 0.1) return { index, seek: c.start }
  // A frame early, so the cut part doesn't flash
  if (source < c.end - 0.03) return { index }
  const next = video[index + 1]
  if (!next) return { ended: true }
  // Pieces that touch (right after a split) play on without a jump, so there's no hitch
  return Math.abs(next.start - source) < 0.05 ? { index: index + 1 } : { index: index + 1, seek: next.start }
}

/** Where a sound clip ends on the timeline */
export function audioEnd(c: { at: number; start: number; end: number }): number {
  return ms(c.at + clipLength(c))
}

/** Drag a sound clip along the timeline (never before the start) */
export function moveAudio<T extends AudioClip>(c: T, at: number): T {
  return { ...c, at: ms(Math.max(0, at)) }
}

/** Drag one end of a sound clip. Trimming the start keeps the rest of the sound where it was. */
export function trimAudio<T extends AudioClip>(c: T, edge: 'start' | 'end', delta: number): T {
  if (edge === 'end') return { ...c, end: ms(clamp(c.end + delta, c.start + MIN_CLIP, c.length)) }
  // Not before the file's start, not before 0 on the timeline, not shorter than MIN_CLIP
  const d = clamp(delta, Math.max(-c.start, -c.at), c.end - MIN_CLIP - c.start)
  return { ...c, start: ms(c.start + d), at: ms(c.at + d) }
}

// ---------------------------------------------------------------------------
// The main process checks a timeline the screen sent (it trusts nothing from the page).
// File paths are checked there too (they need the disk); this checks shapes and numbers.
// ---------------------------------------------------------------------------

const OFF = 'Something in the timeline is off. Try again.'
const DAY = 24 * 60 * 60

function num(v: unknown, lo: number, hi: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(OFF)
  return v
}

function list(v: unknown, max: number, need = 0): unknown[] {
  if (!Array.isArray(v) || v.length > max || v.length < need) throw new Error(OFF)
  return v
}

function text(v: unknown, max: number): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new Error(OFF)
  return v
}

function audio(v: unknown, kinds: AudioKind[]): AudioClip {
  if (!v || typeof v !== 'object') throw new Error(OFF)
  const r = v as Record<string, unknown>
  const kind = kinds.find((k) => k === r.kind)
  if (!kind) throw new Error(OFF)
  const length = num(r.length, MIN_CLIP / 2, DAY)
  const start = num(r.start, 0, length)
  // A little slack: the screen and ffmpeg can read a file's length a few ms apart
  const end = Math.min(length, num(r.end, start + MIN_CLIP / 2, length + 0.05))
  return {
    id: text(r.id, 100),
    kind,
    file: text(r.file, 1000),
    name: text(r.name, 300),
    at: num(r.at, 0, DAY),
    start,
    end,
    length
  }
}

function textClip(v: unknown): TextClip {
  if (!v || typeof v !== 'object') throw new Error(OFF)
  const r = v as Record<string, unknown>
  const at = num(r.at, 0, DAY)
  const position = TEXT_POSITIONS.find((p) => p === r.position)
  if (!position || (r.style !== 'plain' && r.style !== 'box') || typeof r.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(r.color)) {
    throw new Error(OFF)
  }
  return {
    id: text(r.id, 100),
    text: text(r.text, MAX_TEXT_CHARS),
    at,
    end: num(r.end, at + MIN_CLIP / 2, DAY),
    position,
    style: r.style,
    color: r.color.toLowerCase()
  }
}

/** A clean copy of the timeline the screen sent, or an error with a plain message */
export function parseTimeline(input: unknown, fileLength: number): Timeline {
  if (!input || typeof input !== 'object') throw new Error(OFF)
  const r = input as Record<string, unknown>
  const video = list(r.video, MAX_VIDEO_CLIPS, 1).map((v) => {
    if (!v || typeof v !== 'object') throw new Error(OFF)
    const c = v as Record<string, unknown>
    const start = num(c.start, 0, fileLength)
    const end = Math.min(fileLength, num(c.end, start + MIN_CLIP / 2, fileLength + 0.05))
    if (end - start < MIN_CLIP / 2) throw new Error(OFF)
    return { id: text(c.id, 100), start, end }
  })
  const voice = list(r.voice, MAX_AUDIO_CLIPS).map((v) => audio(v, ['voice']))
  const sound = list(r.sound, MAX_AUDIO_CLIPS).map((v) => audio(v, ['music', 'sfx']))
  const vol = r.volume && typeof r.volume === 'object' ? (r.volume as Record<string, unknown>) : {}
  return {
    video,
    voice,
    sound,
    volume: { video: num(vol.video, 0, MAX_VOLUME), voice: num(vol.voice, 0, MAX_VOLUME), sound: num(vol.sound, 0, MAX_VOLUME) },
    duck: r.duck !== false,
    text: r.text === undefined ? [] : list(r.text, MAX_TEXT_CLIPS).map(textClip)
  }
}
