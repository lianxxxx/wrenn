// Beat finding: Wrenn measures each song's beat so the music can be stretched to 120 BPM
// and start on a beat. The scenes are built on a 0.5 second grid (120 BPM), so this is what
// makes the cuts and the sound effects land on the music.
// These tests use made-up click tracks, so the right answer is known.

import { expect, test } from '@playwright/test'
import { findBeat, tempoFor } from '../src/main/audio/beats'

const RATE = 11025

// A click track: a short burst of noise on every beat, quiet hiss in between.
// accentEvery: every Nth click is louder (like a kick on beat one).
function clicks(bpm: number, offset: number, seconds = 30): Float32Array {
  const samples = new Float32Array(Math.round(seconds * RATE))
  let seed = 1
  const noise = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff - 0.5
  }
  for (let i = 0; i < samples.length; i++) samples[i] = noise() * 0.02
  const period = 60 / bpm
  for (let t = offset; t < seconds; t += period) {
    const start = Math.round(t * RATE)
    for (let j = 0; j < 400 && start + j < samples.length; j++) {
      samples[start + j] += noise() * Math.exp(-j / 80)
    }
  }
  return samples
}

for (const [bpm, offset] of [
  [100, 0.3],
  [120, 0.0],
  [128, 0.12],
  [90, 0.45]
] as const) {
  test(`finds ${bpm} BPM starting at ${offset}s`, () => {
    const beat = findBeat(clicks(bpm, offset), RATE)
    expect(beat).not.toBeNull()
    expect(Math.abs(beat!.bpm - bpm)).toBeLessThan(1.5)
    // The first beat can be any beat of the grid, so compare against the grid
    const period = 60 / bpm
    const off = ((beat!.offset - offset) % period + period) % period
    expect(Math.min(off, period - off)).toBeLessThan(0.03)
  })
}

test('silence has no beat', () => {
  expect(findBeat(new Float32Array(RATE * 10), RATE)).toBeNull()
})

test('a short clip has no beat', () => {
  expect(findBeat(clicks(120, 0, 2), RATE)).toBeNull()
})

test('tempo: stretches a song close to 120 BPM onto 120', () => {
  expect(tempoFor(100)).toBeCloseTo(1.2, 3)
  // Small differences too, they drift over a whole video
  expect(tempoFor(119.5)).toBeCloseTo(1.0042, 3)
  expect(tempoFor(128)).toBeCloseTo(0.9375, 3)
  expect(tempoFor(120)).toBe(1)
})

test('tempo: half or double time counts too (60 or 240 BPM fit the grid as they are)', () => {
  expect(tempoFor(60)).toBe(1)
  expect(tempoFor(240)).toBe(1)
  // 64 BPM is half of 128: stretch like 128
  expect(tempoFor(64)).toBeCloseTo(0.9375, 3)
})

test('tempo: a song too far from 120 BPM does not fit', () => {
  // 85 BPM: x1.41 to 120 or x0.71 to 60, both too much
  expect(tempoFor(85)).toBeNull()
})
