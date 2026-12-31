// The time-left math for the progress screen. Plain functions, no app window.

import { expect, test } from '@playwright/test'
import {
  addRun,
  averageLook,
  averageTimes,
  averageVoice,
  DEFAULT_LOOK_TIMES,
  DEFAULT_TIMES,
  DEFAULT_VOICE_TIMES,
  estimate,
  KEEP_RUNS,
  partLeft,
  SONG_EXTRA_SECONDS
} from '../src/main/eta'
import { steadyProgress, timeLeftText, type ShownProgress } from '../src/renderer/src/timeLeft'

const times = { claude: 300, render: 100, sound: 20 }

test('averages past runs, or uses the first-time guess', () => {
  expect(averageTimes(undefined, DEFAULT_TIMES['30'])).toEqual(DEFAULT_TIMES['30'])
  const runs = [
    { claude: 200, render: 80, sound: 10 },
    { claude: 400, render: 120, sound: 30 }
  ]
  expect(averageTimes(runs, DEFAULT_TIMES['30'])).toEqual({ claude: 300, render: 100, sound: 20 })
})

test('ElevenLabs songs are timed apart from other sound', () => {
  const runs = [
    // An old run from before "kind" was saved counts as other music
    { claude: 200, render: 80, sound: 10 },
    { claude: 400, render: 120, sound: 30, kind: 'other' as const },
    { claude: 300, render: 100, sound: 90, kind: 'elevenlabs' as const }
  ]
  // Claude Code and rendering use every run
  expect(averageTimes(runs, DEFAULT_TIMES['30'])).toEqual({ claude: 300, render: 100, sound: 20 })
  expect(averageTimes(runs, DEFAULT_TIMES['30'], 'elevenlabs')).toEqual({ claude: 300, render: 100, sound: 90 })
  // No song yet: the first-time guess plus a bit for the song
  const noSong = averageTimes(runs.slice(0, 2), DEFAULT_TIMES['30'], 'elevenlabs')
  expect(noSong.sound).toBe(DEFAULT_TIMES['30'].sound + SONG_EXTRA_SECONDS)
})

test('ChatGPT and Claude are timed apart', () => {
  const runs = [
    // Runs from before "ai" was saved were all Claude
    { claude: 200, render: 80, sound: 10 },
    { claude: 400, render: 120, sound: 30, ai: 'claude' as const },
    { claude: 900, render: 100, sound: 20, ai: 'codex' as const }
  ]
  // The AI part only uses runs from the same AI. Rendering and sound use every run.
  expect(averageTimes(runs, DEFAULT_TIMES['30'], 'other', 'claude')).toEqual({ claude: 300, render: 100, sound: 20 })
  expect(averageTimes(runs, DEFAULT_TIMES['30'], 'other', 'codex')).toEqual({ claude: 900, render: 100, sound: 20 })
  // No ChatGPT video yet: the first-time guess
  expect(averageTimes(runs.slice(0, 2), DEFAULT_TIMES['30'], 'other', 'codex').claude).toBe(DEFAULT_TIMES['30'].claude)
})

test('while the AI still works, the bar stops before the render part', () => {
  // The AI runs 10 times longer than expected: the bar must not say it's nearly done
  const late = estimate({ stage: 'claude', times, elapsed: 3000, stageElapsed: 3000 })
  const aiShare = times.claude / (times.claude + times.render + times.sound + 2)
  expect(late.progress).toBeLessThanOrEqual(aiShare)
  expect(late.progress).toBeLessThan(0.9)
})

test('each AI keeps its own newest runs', () => {
  let runs = [{ claude: 100, render: 50, sound: 10, ai: 'claude' as const }]
  for (let i = 0; i < KEEP_RUNS + 2; i++) runs = addRun(runs, { claude: 900, render: 50, sound: 10, ai: 'codex' })
  // Many ChatGPT videos don't push out Claude's only run
  expect(runs.filter((r) => r.ai === 'claude')).toHaveLength(1)
  expect(runs.filter((r) => r.ai === 'codex')).toHaveLength(KEEP_RUNS)
  // The free AI learns from its own videos too
  runs = addRun(runs, { claude: 700, render: 50, sound: 10, ai: 'free' })
  expect(averageTimes(runs, times, 'other', 'free').claude).toBe(700)
})

test('keeps only the newest runs', () => {
  let runs = addRun(undefined, { claude: 1, render: 1, sound: 1 })
  for (let i = 2; i <= KEEP_RUNS + 2; i++) runs = addRun(runs, { claude: i, render: 1, sound: 1 })
  expect(runs).toHaveLength(KEEP_RUNS)
  expect(runs[runs.length - 1].claude).toBe(KEEP_RUNS + 2)
})

test('a part that runs long never reaches zero and keeps shrinking', () => {
  expect(partLeft(100, 10)).toBeCloseTo(90)
  const late = partLeft(100, 150)
  const later = partLeft(100, 200)
  expect(late).toBeGreaterThan(0)
  expect(later).toBeGreaterThan(0)
  expect(later).toBeLessThan(late)
})

test('the estimate moves forward through the parts', () => {
  const start = estimate({ stage: 'claude', times, elapsed: 0, stageElapsed: 0 })
  expect(start.progress).toBe(0)
  expect(start.secondsLeft).toBeCloseTo(422)

  const midClaude = estimate({ stage: 'claude', times, elapsed: 150, stageElapsed: 150 })
  expect(midClaude.progress).toBeGreaterThan(0.3)
  expect(midClaude.secondsLeft).toBeCloseTo(272)

  // Rendering uses the real speed: 50 of 100 frames in 40 seconds means 40 more seconds
  const midRender = estimate({ stage: 'render', times, elapsed: 340, stageElapsed: 40, frame: 50, total: 100 })
  expect(midRender.secondsLeft).toBeCloseTo(40 + 20 + 2)

  const end = estimate({ stage: 'sound', times, elapsed: 500, stageElapsed: 60 })
  expect(end.secondsLeft).toBeGreaterThanOrEqual(0)
  expect(end.progress).toBeLessThan(1)
})

test('the screen never steps back', () => {
  let shown = steadyProgress({ percent: 0 }, { progress: 0.4, secondsLeft: 200 })
  expect(shown).toEqual({ percent: 40, secondsLeft: 200 })
  // A worse guess: the bar and the time left hold still
  shown = steadyProgress(shown, { progress: 0.3, secondsLeft: 260 })
  expect(shown).toEqual({ percent: 40, secondsLeft: 200 })
  shown = steadyProgress(shown, { progress: 0.5, secondsLeft: 150 })
  expect(shown).toEqual({ percent: 50, secondsLeft: 150 })
})

test('time left reads in plain words', () => {
  expect(timeLeftText(undefined, 0)).toBe('Working out the time left')
  expect(timeLeftText(-5, 95)).toBe('Almost done')
  expect(timeLeftText(30, 95)).toBe('Almost done')
  expect(timeLeftText(60, 80)).toBe('About 1 min left')
  expect(timeLeftText(150, 60)).toBe('About 3 min left')
  expect(timeLeftText(600, 10)).toBe('About 10 min left')
})

test('"Almost done" starts at 45 seconds left, once the bar is at 90%', () => {
  expect(timeLeftText(45, 90)).toBe('Almost done')
  expect(timeLeftText(46, 95)).toBe('About 1 min left')
  expect(timeLeftText(89, 95)).toBe('About 1 min left')
  expect(timeLeftText(91, 95)).toBe('About 2 min left')
  // The guess says it's nearly over, but the bar isn't: no "Almost done" yet
  expect(timeLeftText(30, 60)).toBe('About 1 min left')
  expect(timeLeftText(0, 89)).toBe('About 1 min left')
  // A broken number never shows as a time
  expect(timeLeftText(Number.NaN, 95)).toBe('Working out the time left')
  expect(timeLeftText(Number.POSITIVE_INFINITY, 95)).toBe('Working out the time left')
})

test('the screen ignores missing or broken numbers', () => {
  const shown = { percent: 40, secondsLeft: 200 }
  // An event with no estimate changes nothing
  expect(steadyProgress(shown, {})).toEqual(shown)
  expect(steadyProgress(shown, { secondsLeft: Number.NaN })).toEqual(shown)
  expect(steadyProgress(shown, { secondsLeft: Number.POSITIVE_INFINITY })).toEqual(shown)
  // Out of range values stay between 0 and 100, and never below 0 seconds
  expect(steadyProgress({ percent: 0 }, { progress: 1.7, secondsLeft: -30 })).toEqual({ percent: 100, secondsLeft: 0 })
  expect(steadyProgress({ percent: 0 }, { progress: -0.5 })).toEqual({ percent: 0, secondsLeft: undefined })
})

test('over a whole video, the bar never goes back and the time never goes up', () => {
  // Claude Code runs twice as long as guessed, then rendering speeds up and slows down
  const updates = [
    ...Array.from({ length: 60 }, (_, i) => estimate({ stage: 'claude', times, elapsed: i * 10, stageElapsed: i * 10 })),
    ...[10, 30, 35, 60, 90, 95, 100].map((frame, i) =>
      estimate({ stage: 'render', times, elapsed: 600 + i * 15, stageElapsed: 1 + i * 15, frame, total: 100 })
    ),
    ...Array.from({ length: 10 }, (_, i) => estimate({ stage: 'sound', times, elapsed: 710 + i * 5, stageElapsed: i * 5 }))
  ]
  let shown: ShownProgress = { percent: 0 }
  for (const update of updates) {
    const next = steadyProgress(shown, update)
    expect(next.percent).toBeGreaterThanOrEqual(shown.percent)
    // The estimate stops at 99%: only "done" means finished
    expect(next.percent).toBeLessThan(100)
    expect(next.secondsLeft).toBeGreaterThanOrEqual(0)
    if (shown.secondsLeft !== undefined) expect(next.secondsLeft).toBeLessThanOrEqual(shown.secondsLeft)
    shown = next
  }
})

// With the look check on, there's a 4th part between the AI and rendering
const withLook = { claude: 300, look: 60, render: 100, sound: 20 }

test('look check: its part sits between the AI and rendering', () => {
  const start = estimate({ stage: 'claude', times: withLook, elapsed: 0, stageElapsed: 0 })
  expect(start.secondsLeft).toBeCloseTo(300 + 60 + 100 + 20 + 2)

  const midLook = estimate({ stage: 'look', times: withLook, elapsed: 330, stageElapsed: 30 })
  expect(midLook.secondsLeft).toBeCloseTo(30 + 100 + 20 + 2)
  expect(midLook.progress).toBeGreaterThan(start.progress)

  // A look check that runs long doesn't push the bar into the render part
  const lateLook = estimate({ stage: 'look', times: withLook, elapsed: 3000, stageElapsed: 2700 })
  expect(lateLook.progress).toBeLessThanOrEqual((300 + 60) / (300 + 60 + 100 + 20 + 2))

  // Look check off (no "look" time): same numbers as before
  expect(estimate({ stage: 'claude', times, elapsed: 0, stageElapsed: 0 }).secondsLeft).toBeCloseTo(422)
})

test('look check: timed from past runs of the same AI, or the first-time guess', () => {
  expect(averageLook(undefined, DEFAULT_LOOK_TIMES['30'])).toBe(DEFAULT_LOOK_TIMES['30'])
  const runs = [
    // Older runs (or look check off) have no look time: skipped
    { claude: 200, render: 80, sound: 10 },
    { claude: 200, render: 80, sound: 10, look: 50 },
    { claude: 200, render: 80, sound: 10, look: 70, ai: 'claude' as const },
    { claude: 900, render: 80, sound: 10, look: 300, ai: 'codex' as const }
  ]
  expect(averageLook(runs, DEFAULT_LOOK_TIMES['30'], 'claude')).toBe(60)
  expect(averageLook(runs, DEFAULT_LOOK_TIMES['30'], 'codex')).toBe(300)
  expect(averageLook(runs.slice(0, 1), DEFAULT_LOOK_TIMES['30'], 'claude')).toBe(DEFAULT_LOOK_TIMES['30'])
})

// With the AI voice, ElevenLabs reads the script between rendering and the sound
const withVoice = { claude: 300, render: 100, voice: 30, sound: 20 }

test('AI voice: its part sits between rendering and the sound', () => {
  const rendering = estimate({ stage: 'render', times: withVoice, elapsed: 300, stageElapsed: 0 })
  expect(rendering.secondsLeft).toBeCloseTo(100 + 30 + 20 + 2)

  const midVoice = estimate({ stage: 'voice', times: withVoice, elapsed: 410, stageElapsed: 10 })
  expect(midVoice.secondsLeft).toBeCloseTo(20 + 20 + 2)
  expect(midVoice.progress).toBeGreaterThan(rendering.progress)

  // While the AI works, the voice is counted in the whole
  const start = estimate({ stage: 'claude', times: withVoice, elapsed: 0, stageElapsed: 0 })
  expect(start.secondsLeft).toBeCloseTo(300 + 100 + 30 + 20 + 2)
})

test('AI voice: timed from past runs that had one, or the first-time guess', () => {
  expect(averageVoice(undefined, DEFAULT_VOICE_TIMES['15'])).toBe(DEFAULT_VOICE_TIMES['15'])
  const runs = [
    { claude: 200, render: 80, sound: 10 },
    { claude: 200, render: 80, sound: 10, voice: 20 },
    { claude: 200, render: 80, sound: 10, voice: 40 }
  ]
  expect(averageVoice(runs, DEFAULT_VOICE_TIMES['15'])).toBe(30)
})
