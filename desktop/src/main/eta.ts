// How far along a video is, and about how long is left.
// Plain math only (no Electron), so the tests can check it directly.
//
// A video has 3 slow parts: the AI (Claude or ChatGPT) making the scene, rendering the
// frames, and adding the sound. With the look check on (Settings), a 4th part sits between
// the AI and rendering: Wrenn takes stills and the AI fixes what looks bad. We guess each part from past videos of the same length
// (see timings.ts), and use the real frame count while rendering.
// The AI part is still called "claude" in the numbers, so saved timings keep working.

import type { AiId } from '../shared/models'

export type VideoLength = '15' | '30' | '60'

// Seconds each part took (or should take). look is only there when the look check is on,
// voice only when ElevenLabs reads an AI voiceover (between rendering and the sound).
export type StageTimes = { claude: number; look?: number; render: number; voice?: number; sound: number }

export type EtaStage = 'claude' | 'look' | 'render' | 'voice' | 'sound'

// First-time guesses, before Wrenn has finished any video of that length
export const DEFAULT_TIMES: Record<VideoLength, StageTimes> = {
  '15': { claude: 240, render: 60, sound: 20 },
  '30': { claude: 360, render: 120, sound: 25 },
  '60': { claude: 540, render: 240, sound: 35 }
}

// First-time guesses for the look check (stills, then a short second AI run)
export const DEFAULT_LOOK_TIMES: Record<VideoLength, number> = { '15': 90, '30': 120, '60': 150 }

// The v2 brief (Claude and ChatGPT) works longer and looks up to 3 times.
// Measured on 2026-12-29: a 15 second video took 6.5 minutes to build and 17 to look at and fix.
export const SHOWREEL_TIMES: Record<VideoLength, StageTimes> = {
  '15': { claude: 400, look: 1000, render: 60, sound: 20 },
  '30': { claude: 600, look: 1200, render: 120, sound: 25 },
  '60': { claude: 900, look: 1400, render: 240, sound: 35 }
}

// First-time guesses for ElevenLabs reading the AI voiceover (one call per line)
export const DEFAULT_VOICE_TIMES: Record<VideoLength, number> = { '15': 15, '30': 25, '60': 40 }

// The sound part is much slower when ElevenLabs makes a song, so we time it separately.
// "other" is Wrenn's music, the user's own song, or sound effects only.
export type SoundKind = 'elevenlabs' | 'other'

// First-time guess for the extra seconds an ElevenLabs song adds to the sound part
export const SONG_EXTRA_SECONDS = 45

// A past run. `kind` is missing in older timings.json files: those count as "other".
// `ai` is missing in runs from before ChatGPT support: those were all Claude.
// `showreel`: made with the v2 brief. Its AI times say nothing about the other runs.
export type PastRun = StageTimes & { kind?: SoundKind; ai?: AiId; showreel?: boolean }

// Moving the file to Videos\Wrenn at the very end
const SAVE_SECONDS = 2

// How many past videos per length we keep for the average
export const KEEP_RUNS = 5

// The average of the past runs, or the first-time guess when there are none.
// Rendering uses every run. The AI part only uses runs from the same AI (ChatGPT and
// Claude work at different speeds), and the sound part only runs with the same kind of music.
export function averageTimes(
  runs: PastRun[] | undefined,
  fallback: StageTimes,
  kind: SoundKind = 'other',
  ai: AiId = 'claude'
): StageTimes {
  const all = runs ?? []
  const avg = (list: PastRun[], key: 'claude' | 'render' | 'sound'): number =>
    list.reduce((sum, r) => sum + r[key], 0) / list.length
  const sameAi = all.filter((r) => (r.ai ?? 'claude') === ai)
  const sameSound = all.filter((r) => (r.kind ?? 'other') === kind)
  const soundGuess = kind === 'elevenlabs' ? fallback.sound + SONG_EXTRA_SECONDS : fallback.sound
  return {
    claude: sameAi.length > 0 ? avg(sameAi, 'claude') : fallback.claude,
    render: all.length > 0 ? avg(all, 'render') : fallback.render,
    sound: sameSound.length > 0 ? avg(sameSound, 'sound') : soundGuess
  }
}

// The look check's expected seconds: the average of past runs from the same AI that had one
// (older runs and runs with the look check off have no look time), or the first-time guess.
export function averageLook(runs: PastRun[] | undefined, fallback: number, ai: AiId = 'claude'): number {
  const timed = (runs ?? []).filter((r) => typeof r.look === 'number' && (r.ai ?? 'claude') === ai)
  if (timed.length === 0) return fallback
  return timed.reduce((sum, r) => sum + (r.look ?? 0), 0) / timed.length
}

// The AI voice's expected seconds: the average of past runs that had one, or the first-time guess
export function averageVoice(runs: PastRun[] | undefined, fallback: number): number {
  const timed = (runs ?? []).filter((r) => typeof r.voice === 'number')
  if (timed.length === 0) return fallback
  return timed.reduce((sum, r) => sum + (r.voice ?? 0), 0) / timed.length
}

// Adds a finished run and keeps only the newest few for each AI,
// so many ChatGPT videos don't push out Claude's history (or the other way round)
export function addRun(runs: PastRun[] | undefined, run: PastRun): PastRun[] {
  const all = [...(runs ?? []), run]
  const aiOf = (r: PastRun) => r.ai ?? 'claude'
  const keep = new Set([
    ...all.filter((r) => aiOf(r) === 'claude').slice(-KEEP_RUNS),
    ...all.filter((r) => aiOf(r) === 'codex').slice(-KEEP_RUNS)
  ])
  return all.filter((r) => keep.has(r))
}

// Time left in a part that should take `expected` seconds and has run for `elapsed`.
// Counts down normally, but slows down near the end instead of hitting zero,
// so a part that runs long never says "0 seconds" while it's still going.
export function partLeft(expected: number, elapsed: number): number {
  if (expected <= 0) return 0
  const tail = 0.15 * expected
  const slowFrom = expected - tail
  if (elapsed < slowFrom) return expected - elapsed
  return tail * Math.exp(-(elapsed - slowFrom) / tail)
}

export type EtaInput = {
  stage: EtaStage
  // Expected seconds for each part (averaged from past runs)
  times: StageTimes
  // Seconds since the job started, and since this part started
  elapsed: number
  stageElapsed: number
  // Only while rendering
  frame?: number
  total?: number
}

// progress: 0 to 1 for the whole video. secondsLeft: never negative.
export function estimate(input: EtaInput): { progress: number; secondsLeft: number } {
  const { stage, times, stageElapsed } = input
  // No look time means the look check is off: that part takes no time
  const look = times.look ?? 0
  // Same for the AI voice
  const voice = times.voice ?? 0
  let left: number

  if (stage === 'claude') {
    left = partLeft(times.claude, stageElapsed) + look + times.render + voice + times.sound
  } else if (stage === 'look') {
    left = partLeft(look, stageElapsed) + times.render + voice + times.sound
  } else if (stage === 'render') {
    left = renderLeft(input) + voice + times.sound
  } else if (stage === 'voice') {
    left = partLeft(voice, stageElapsed) + times.sound
  } else {
    left = partLeft(times.sound, stageElapsed)
  }
  left = Math.max(0, left + SAVE_SECONDS)

  const elapsed = Math.max(0, input.elapsed)
  let progress = elapsed + left > 0 ? elapsed / (elapsed + left) : 0
  // While the AI still works, the bar stops at the AI's share of the whole video.
  // Otherwise a slow AI run creeps the bar to 99% and says "Almost done" before
  // rendering has even started. The look check (a second AI run) gets the same stop.
  if (stage === 'claude' || stage === 'look') {
    const whole = times.claude + look + times.render + voice + times.sound + SAVE_SECONDS
    const share = stage === 'claude' ? times.claude : times.claude + look
    if (whole > 0) progress = Math.min(progress, share / whole)
  }
  return { progress: Math.min(0.99, Math.max(0, progress)), secondsLeft: left }
}

// While rendering we know how many frames are done, so we can measure the real speed.
// The first few frames are a shaky measure, so we mix in the guess until 10% is done.
function renderLeft({ times, stageElapsed, frame = 0, total = 0 }: EtaInput): number {
  const guess = partLeft(times.render, stageElapsed)
  if (frame <= 0 || total <= 0 || stageElapsed <= 0) return guess
  const measured = (stageElapsed / frame) * Math.max(0, total - frame)
  const trust = Math.min(1, frame / (0.1 * total))
  return trust * measured + (1 - trust) * guess
}
