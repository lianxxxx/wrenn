// The map of a song: its beats, quiet parts and hits. Wrenn makes it before the AI
// builds the video, so the scenes can follow the song (at the song's own speed), and picks the
// part of the song whose biggest hit lands where a video wants its best moment.
// Plain math (no Electron, no ffmpeg), so the tests can check it.

import { findBeat } from './beats'

export type SongMap = {
  /** Seconds into the song where playing starts. Video second 0 is a beat. */
  start: number
  /** Speed change (1 = the song's own speed). Only used to fit another song to a finished video. */
  tempo: number
  bpm: number
  /** Seconds between two beats. Everything below is in seconds of the video. */
  beat: number
  quiet: [number, number][]
  hits: number[]
  /** The biggest hit. Wrenn cuts the music for one beat right before it. */
  bigHit: number
  /** The big hit really jumps out of the song (a flat song has none) */
  strong: boolean
  /** The last note. The music rings out after it. */
  lastNote: number
}

/** What a new song has to keep when it goes under a finished video */
export type KeepTiming = Pick<SongMap, 'beat' | 'bigHit' | 'lastNote'>

// Where the best moment of a video wants to be, as a part of its length
const BEST_PLACE = 0.62
const EARLIEST = 0.35
const LATEST = 0.82
// How long the logo stays after the last note, about
const RING_OUT = 2.2
const BAR = 4
// A jump of this many dB from one bar to the next is a hit
const HIT_DB = 2.5
const QUIET_DB = 4
const MAX_HITS = 8
// Seconds a beat of the map may be off the song's own drums
const MOST_OFF = 0.07
// The most a song may be sped up or slowed down to fit a finished video
const MAX_STRETCH = 1.25

/** Undefined when the song has no clear beat, or is too short for this video. */
export function songMap(samples: Float32Array, rate: number, duration: number, keep?: KeepTiming): SongMap | undefined {
  const rough = roughBeat(samples, rate)
  if (!rough) return undefined
  const songLength = samples.length / rate
  const rise = rises(samples, rate)
  const { period, offset } = sharpen(rise, 60 / rough.bpm, rough.offset)
  const tempo = keep ? fit(period, keep.beat) : 1
  if (tempo === undefined) return undefined
  // Another song counted at half or double speed still sits on the video's beats
  const beat = keep ? keep.beat : period

  const count = Math.floor((songLength - offset) / period)
  const levels = beatLevels(samples, rate, offset, period, count)
  const average = levels.reduce((a, b) => a + b, 0) / count
  const mean = (from: number, to: number): number => {
    const part = levels.slice(Math.max(0, from), Math.min(count, to))
    return part.length ? part.reduce((a, b) => a + b, 0) / part.length : average
  }
  const jump = (k: number): number => mean(k, k + BAR) - mean(k - BAR, k)

  // Every beat that can be the big hit, with the video second it would land on
  const step = period / tempo
  let best: { score: number; k: number; hit: number } | undefined
  for (let k = BAR; k < count - BAR; k++) {
    const places = keep ? [keep.bigHit] : beatsBetween(duration * EARLIEST, duration * LATEST, step)
    for (const hit of places) {
      const start = offset + k * period - hit * tempo
      if (start < -0.001 || start + duration * tempo > songLength) continue
      const first = Math.round((start - offset) / period)
      const score =
        jump(k) +
        // The hit has to stay big, not be one loud beat
        0.4 * (mean(k, k + 2 * BAR) - average) -
        12 * Math.abs(hit / duration - BEST_PLACE) -
        // An opening with almost no sound is a weak opening
        0.5 * Math.max(0, average - 6 - mean(first, first + BAR))
      if (!best || score > best.score) best = { score, k, hit }
    }
  }
  if (!best) return undefined
  if (!steady(rise, period, offset, offset + best.k * period - best.hit * tempo, duration * tempo)) return undefined

  const start = Math.max(0, offset + best.k * period - best.hit * tempo)
  const first = Math.round((start - offset) / period)
  // From the real start, not from the first beat: a song at half the video's speed can start between two of its beats
  const inVideo = (k: number): number => round((offset + k * period - start) / tempo)
  const end = keep ? keep.lastNote : lastNote(duration, best.hit, step)
  const last = Math.floor(duration / step) + first

  // The big hit always counts. After the last note the music only fades.
  const hits = [best.k]
  const strongest = Array.from({ length: Math.max(0, last - first - 1) }, (_, i) => first + 1 + i)
    .filter((k) => jump(k) >= HIT_DB && inVideo(k) <= end)
    .sort((a, b) => jump(b) - jump(a))
  for (const k of strongest) {
    if (hits.length < MAX_HITS && hits.every((h) => Math.abs(h - k) >= BAR)) hits.push(k)
  }

  // Bars well below the song's average, joined together
  const quiet: [number, number][] = []
  for (let k = first; k < last; k++) {
    if (mean(k - 1, k + 2) > average - QUIET_DB) continue
    const now = quiet.at(-1)
    if (now && inVideo(k) - now[1] < step * 1.5) now[1] = inVideo(k + 1)
    else quiet.push([inVideo(k), inVideo(k + 1)])
  }

  return {
    start,
    tempo,
    bpm: Math.round(600 / beat) / 10,
    beat: Math.round(beat * 10000) / 10000,
    quiet: quiet.filter(([a, b]) => b - a >= step * 2).map(([a, b]) => [a, Math.min(b, round(duration))]),
    hits: hits.map(inVideo).sort((a, b) => a - b),
    bigHit: round(best.hit),
    strong: jump(best.k) >= HIT_DB,
    lastNote: round(end)
  }
}

// One speed for the whole song: does it also hold in the part we play? Live drums can drift, and a
// song can change speed. Then no map is better than a wrong one. Listens to about 6 seconds at a time.
function steady(rise: Float32Array, period: number, offset: number, start: number, length: number): boolean {
  for (let from = Math.max(0, start); from + 3 < start + length; from += 6) {
    const to = Math.min(from + 6, start + length)
    const first = offset + Math.ceil((from - offset) / period) * period
    const near = Math.max(...[-0.03, -0.015, 0, 0.015, 0.03].map((shift) => onDrums(rise, period, first + shift, to)))
    // Not further than this: the drums between two beats are allowed to be loud
    for (let shift = MOST_OFF; shift < period * 0.22; shift += 0.01) {
      if (Math.max(onDrums(rise, period, first + shift, to), onDrums(rise, period, first - shift, to)) > near * 1.5 + 0.02) return false
    }
  }
  return true
}

const round = (t: number): number => Math.round(t * 1000) / 1000

function beatsBetween(from: number, to: number, step: number): number[] {
  const list: number[] = []
  for (let n = Math.ceil(from / step); n * step <= to; n++) list.push(n * step)
  return list
}

// The start of a bar (counted from the big hit) that leaves the logo about RING_OUT seconds
function lastNote(duration: number, hit: number, step: number): number {
  const bars = Math.round((duration - RING_OUT - hit) / (step * BAR))
  const onBar = hit + bars * step * BAR
  if (bars > 0 && onBar <= duration - 1.2 && onBar >= duration - 4) return onBar
  // No bar starts there: the nearest beat does
  return hit + Math.round((duration - RING_OUT - hit) / step) * step
}

// How much faster the song has to play so its beats fall on the video's. Undefined: too much.
function fit(period: number, target: number): number | undefined {
  const options = [period / 2, period, period * 2].map((p) => p / target).filter((t) => t <= MAX_STRETCH && t >= 1 / MAX_STRETCH)
  return options.sort((a, b) => Math.abs(Math.log(a)) - Math.abs(Math.log(b)))[0]
}

// findBeat on the start of the song, or further in when it starts without drums. Never on the whole
// song: its speed is only right to a quarter BPM, and over minutes even clear drums drift off that.
function roughBeat(samples: Float32Array, rate: number): { bpm: number; offset: number } | undefined {
  for (let from = 0; from === 0 || (from + 20) * rate < samples.length; from += 30) {
    const found = findBeat(samples.subarray(from * rate, (from + 40) * rate), rate)
    if (found) return { bpm: found.bpm, offset: from + found.offset }
  }
  return undefined
}

// findBeat is right to a quarter BPM. Over a minute that drifts off the drums, so try the speeds
// and starts right around it on the whole song.
function sharpen(rise: Float32Array, period: number, offset: number): { period: number; offset: number } {
  let best = { score: -1, period, offset }
  for (let n = -30; n <= 30; n++) {
    const p = 60 / (60 / period + n * 0.01)
    for (let shift = -0.04; shift <= 0.04; shift += 0.005) {
      const score = onDrums(rise, p, (offset + shift) % p, Infinity)
      if (score > best.score) best = { score, period: p, offset: Math.max(0, offset + shift) }
    }
  }
  return { period: best.period, offset: best.offset % best.period }
}

// How much louder the sound gets, 200 times a second: a drum is a jump
const RISE_RATE = 200
function rises(samples: Float32Array, rate: number): Float32Array {
  const hop = rate / RISE_RATE
  const loud = new Float32Array(Math.floor(samples.length / hop))
  for (let i = 0; i < loud.length; i++) {
    let sum = 0
    const to = Math.round((i + 1) * hop)
    for (let j = Math.round(i * hop); j < to; j++) sum += samples[j] * samples[j]
    loud[i] = Math.log1p(1000 * (sum / hop))
  }
  return loud.map((v, i) => (i > 0 ? Math.max(0, v - loud[i - 1]) : 0))
}

// How well beats at this speed, from this second on, land on the drums
function onDrums(rise: Float32Array, period: number, from: number, to: number): number {
  let sum = 0
  let beats = 0
  for (let t = from; t < to; t += period) {
    const i = Math.round(t * RISE_RATE)
    if (i > rise.length - 2) break
    if (i > 0) sum += Math.max(rise[i], 0.7 * rise[i - 1], 0.7 * rise[i + 1])
    beats++
  }
  return beats ? sum / beats : 0
}

// How loud each beat is, in dB. The bass counts double: that's what makes a drop feel big.
function beatLevels(samples: Float32Array, rate: number, offset: number, period: number, count: number): number[] {
  const bass = new Float32Array(samples.length)
  const pull = 1 - Math.exp((-2 * Math.PI * 150) / rate)
  for (let i = 1; i < samples.length; i++) bass[i] = bass[i - 1] + pull * (samples[i] - bass[i - 1])
  return Array.from({ length: count }, (_, k) => {
    const from = Math.round((offset + k * period) * rate)
    const to = Math.min(samples.length, Math.round((offset + (k + 1) * period) * rate))
    let sum = 0
    for (let i = from; i < to; i++) sum += samples[i] * samples[i] + bass[i] * bass[i]
    return 10 * Math.log10(sum / Math.max(1, to - from) + 1e-6)
  })
}
