// Finds a song's beat (how fast it is, and where the first beat lands), so the mix can
// stretch the song to 120 BPM and start it right on a beat.
//
// Why: the scenes are built on a 0.5 second grid (120 BPM, see the template's CLAUDE.md),
// so cuts and sound effects only land on the music if the music is on that grid too.
// No extra package: ffmpeg reads the song, the math below finds the beat.
//
// How the beat is found:
// 1. Loudness in tiny slices (about 12 ms each).
// 2. "Onsets": how much louder each slice is than the one before (drums and plucks jump).
// 3. Try every speed from 60 to 200 BPM and every starting point, and keep the one whose
//    grid lands on the most onsets. Speeds near 120 get a small bonus, so a song isn't read
//    at half or double its real speed.

import { spawn } from 'child_process'
import { statSync } from 'fs'

import { getFfmpegPath } from '../render/render'

export type Beat = {
  /** Beats per minute */
  bpm: number
  /** Seconds from the start of the song to its first beat */
  offset: number
}

// The grid the scenes are built on
export const GRID_BPM = 120

// The most a song may be sped up or slowed down. More than this sounds off.
const MAX_STRETCH = 1.25

// Sample rate the song is read at: plenty for finding drums, and small
export const BEAT_RATE = 11025
// Size of one slice, in samples (about 12 ms)
const HOP = 128
// Only the start of the song is needed to find its beat
const READ_SECONDS = 45
// Shorter than this, the beat can't be trusted
const MIN_SECONDS = 6

const MIN_BPM = 60
const MAX_BPM = 200
const BPM_STEP = 0.25

// The grid must land on onsets this much more than on average, or there's no real beat
const MIN_CONFIDENCE = 1.5

// How much a speed near 120 is preferred (in octaves: 1 = half or double speed)
const PRIOR_WIDTH = 0.9

/** Onset strength for each slice: how much louder it got, compared to the moment before. */
function onsets(samples: Float32Array): Float32Array {
  const count = Math.floor(samples.length / HOP)
  const energy = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let sum = 0
    for (let j = i * HOP; j < (i + 1) * HOP; j++) sum += samples[j] * samples[j]
    // Log, so a quiet part of the song still counts
    energy[i] = Math.log1p(1000 * (sum / HOP))
  }
  const rise = new Float32Array(count)
  for (let i = 1; i < count; i++) rise[i] = Math.max(0, energy[i] - energy[i - 1])

  // Take away the local average (about half a second), so loud parts don't win just for being loud
  const half = 22
  const out = new Float32Array(count)
  let windowSum = 0
  for (let i = 0; i < count + half; i++) {
    if (i < count) windowSum += rise[i]
    if (i - 2 * half - 1 >= 0) windowSum -= rise[i - 2 * half - 1]
    const center = i - half
    if (center >= 0 && center < count) {
      const from = Math.max(0, center - half)
      const to = Math.min(count - 1, center + half)
      out[center] = Math.max(0, rise[center] - windowSum / (to - from + 1))
    }
  }
  // A slice and its neighbours: a beat that falls between two slices still counts fully
  const spread = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    spread[i] = Math.max(out[i], i > 0 ? out[i - 1] : 0, i < count - 1 ? out[i + 1] : 0)
  }
  return spread
}

/** Finds the beat of a song. samples: mono sound at the given rate. null when there's no clear beat. */
export function findBeat(samples: Float32Array, rate: number): Beat | null {
  if (samples.length < MIN_SECONDS * rate) return null
  const env = onsets(samples)
  const fps = rate / HOP

  let average = 0
  for (const v of env) average += v
  average /= env.length
  // Silence, or a broken file (NaN is never bigger)
  if (!(average >= 1e-4)) return null

  let best = { score: 0, bpm: 0, phase: 0, mean: 0 }
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += BPM_STEP) {
    const period = (fps * 60) / bpm
    const prior = Math.exp(-0.5 * (Math.log2(bpm / GRID_BPM) / PRIOR_WIDTH) ** 2)
    for (let phase = 0; phase < period; phase++) {
      let sum = 0
      let n = 0
      for (let at = phase; at < env.length; at += period) {
        sum += env[Math.round(at)] ?? 0
        n++
      }
      const mean = sum / n
      const score = mean * prior
      if (score > best.score) best = { score, bpm, phase, mean }
    }
  }

  if (best.mean / average < MIN_CONFIDENCE) return null

  // A slice's onset is seen within the slice that holds it, so its middle is the best guess
  const offset = (best.phase + 0.5) / fps
  return { bpm: best.bpm, offset }
}

/**
 * How much to speed up (above 1) or slow down (below 1) a song of this BPM so it sits on the
 * 120 BPM grid. Half or double time fits too (60 BPM: every beat is a bar's half).
 * 1 when no stretch is needed. null when it would change the song too much (the song doesn't fit).
 */
export function tempoFor(bpm: number): number | null {
  let best = 1
  let bestDistance = Infinity
  for (const fold of [bpm / 2, bpm, bpm * 2]) {
    const factor = GRID_BPM / fold
    const distance = Math.abs(Math.log(factor))
    if (distance < bestDistance) {
      bestDistance = distance
      best = factor
    }
  }
  if (best > MAX_STRETCH || best < 1 / MAX_STRETCH) return null
  // Even a tiny difference adds up: 119.5 BPM drifts an eighth of a second off in 30 seconds
  if (Math.abs(best - 1) < 0.0005) return 1
  return best
}

/** Reads the start of a song as mono samples. Empty when ffmpeg can't read it. */
export function readSamples(file: string, signal?: AbortSignal, seconds = READ_SECONDS): Promise<Float32Array> {
  // Already cancelled: an abort listener added now would never fire, so don't start ffmpeg
  if (signal?.aborted) return Promise.resolve(new Float32Array(0))
  return new Promise((resolve) => {
    const args = ['-hide_banner', '-t', String(seconds), '-i', file, '-ac', '1', '-ar', String(BEAT_RATE), '-f', 'f32le', 'pipe:1']
    const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    const chunks: Buffer[] = []
    const onAbort = (): void => {
      ffmpeg.kill('SIGKILL')
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    ffmpeg.on('error', () => resolve(new Float32Array(0)))
    ffmpeg.on('close', () => {
      signal?.removeEventListener('abort', onAbort)
      const all = Buffer.concat(chunks)
      // Copy into its own buffer: Float32Array needs 4-byte alignment
      const floats = new Float32Array(Math.floor(all.length / 4))
      for (let i = 0; i < floats.length; i++) {
        const v = all.readFloatLE(i * 4)
        // A broken sample (NaN) would spoil every sum it's in
        floats[i] = Number.isFinite(v) ? v : 0
      }
      resolve(floats)
    })
  })
}

export type BeatPlan = {
  /** Seconds into the song where playing starts (its first beat) */
  start: number
  /** Speed change for ffmpeg's atempo (1 = as it is) */
  tempo: number
  /** True when the song now sits on the 120 BPM grid */
  onGrid: boolean
}

/**
 * How to play a song so it sits on the grid: where to start it and how much to speed it up.
 * A song with no clear beat, or too far from 120 BPM, still starts on its first beat (if found)
 * and plays at its own speed. Never throws: sound must never stop a video.
 */
export async function beatPlan(file: string, signal?: AbortSignal): Promise<BeatPlan> {
  const fallback: BeatPlan = { start: 0, tempo: 1, onGrid: false }
  try {
    // Same file, same beat: Wrenn's songs are measured once per app run, not on every video
    const info = statSync(file)
    const key = `${file}|${info.size}|${info.mtimeMs}`
    const known = plans.get(key)
    if (known) return known

    const samples = await readSamples(file, signal)
    // A cancel cuts the read short: don't remember a beat from half a song
    if (signal?.aborted) return fallback
    const beat = findBeat(samples, BEAT_RATE)
    const tempo = beat ? tempoFor(beat.bpm) : null
    const plan: BeatPlan = beat ? { start: beat.offset, tempo: tempo ?? 1, onGrid: tempo !== null } : fallback
    plans.set(key, plan)
    return plan
  } catch {
    return fallback
  }
}

// Beat plans already worked out, by file, size and last change
const plans = new Map<string, BeatPlan>()
