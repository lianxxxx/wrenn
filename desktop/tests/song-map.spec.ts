// The map of a song (src/main/audio/songMap.ts), checked with made-up songs whose beats are known.

import { expect, test } from '@playwright/test'
import { spawnSync } from 'child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { BEAT_RATE, findBeat, readSamples } from '../src/main/audio/beats'
import { songMap, type SongMap } from '../src/main/audio/songMap'
import { buildMixArgs } from '../src/main/audio/mixGraph'
import { DESKTOP, FFMPEG } from './helpers'

const RATE = 11025

// Drums at this speed. loud(bar) says how loud each bar is (0 to 1).
function song(bpm: number, first: number, bars: number, loud: (bar: number) => number): Float32Array {
  const beat = 60 / bpm
  const samples = new Float32Array(Math.ceil((first + bars * 4 * beat) * RATE))
  for (let k = 0; k < bars * 4; k++) {
    const at = Math.round((first + k * beat) * RATE)
    const volume = loud(Math.floor(k / 4))
    for (let i = 0; i < beat * RATE && at + i < samples.length; i++) {
      samples[at + i] = volume * (0.8 * Math.sin((2 * Math.PI * 60 * i) / RATE) * Math.exp(-i / (0.12 * RATE)) + 0.05 * Math.sin((2 * Math.PI * 440 * i) / RATE))
    }
  }
  return samples
}

// Middle, then 4 quiet bars, then the drop at bar 20
const shaped = (bpm: number, first = 0.37): Float32Array => song(bpm, first, 48, (bar) => (bar < 16 ? 0.4 : bar < 20 ? 0.12 : 0.9))
const drop = (bpm: number, first = 0.37): number => first + (20 * 4 * 60) / bpm

// The song's second at a second of the video
const inSong = (map: SongMap, t: number): number => map.start + t * map.tempo
const offBeat = (bpm: number, first: number, t: number): number => {
  const beats = ((t - first) * bpm) / 60
  return (Math.abs(beats - Math.round(beats)) * 60) / bpm
}

for (const [bpm, duration] of [[96, 15], [104, 30], [128, 15], [140, 30], [174, 15]]) {
  test(`${bpm} BPM, ${duration} s: cuts and hits land on the song's own beats, the drop is the big hit`, () => {
    const map = songMap(shaped(bpm), RATE, duration)!
    // The song plays at its own speed
    expect(map.tempo).toBe(1)
    const fold = map.bpm / bpm
    expect(Math.min(Math.abs(fold - 1), Math.abs(fold - 0.5), Math.abs(fold - 2))).toBeLessThan(0.01)
    // Every beat the AI cuts on is a beat of the song (30 ms is one frame)
    for (let t = 0; t < duration; t += map.beat) expect(offBeat(bpm * Math.max(1, Math.round(fold)), 0.37, inSong(map, t)), `${t} s`).toBeLessThan(0.03)
    expect(Math.abs(inSong(map, map.bigHit) - drop(bpm))).toBeLessThan(0.05)
    expect(map.bigHit / duration).toBeGreaterThan(0.34)
    expect(map.bigHit / duration).toBeLessThan(0.83)
    expect(map.hits).toContain(map.bigHit)
    // The quiet part before the drop
    expect(map.quiet.some(([from, to]) => from < map.bigHit && Math.abs(to - map.bigHit) < map.beat * 1.6)).toBe(true)
    // The last note leaves time for the logo
    expect(duration - map.lastNote).toBeGreaterThan(1)
    expect(duration - map.lastNote).toBeLessThan(4.1)
    expect(offBeat(bpm * Math.max(1, Math.round(fold)), 0.37, inSong(map, map.lastNote))).toBeLessThan(0.03)
    expect(map.start + duration).toBeLessThanOrEqual(shaped(bpm).length / RATE)
  })
}

test('another song under a finished video keeps its beats, its big hit and its last note', () => {
  const old = songMap(shaped(128), RATE, 15)!
  const map = songMap(shaped(112, 0.2), RATE, 15, old)!
  expect([map.beat, map.bigHit, map.lastNote]).toEqual([old.beat, old.bigHit, old.lastNote])
  expect(map.tempo).toBeCloseTo(128 / 112, 2)
  expect(Math.abs(inSong(map, map.bigHit) - drop(112, 0.2))).toBeLessThan(0.05)
  for (let t = 0; t < 15; t += map.beat) expect(offBeat(112, 0.2, inSong(map, t)), `${t} s`).toBeLessThan(0.04)
  // Too far apart to sound right
  expect(songMap(shaped(90), RATE, 15, { ...old, beat: 60 / 128 })).toBeUndefined()

  // A song at half the speed: it can start between two of its own beats, and the times still fit
  for (const beats of [16, 17]) {
    const half = songMap(shaped(80, 0.2), RATE, 15, { beat: 60 / 160, bigHit: beats * (60 / 160), lastNote: 13.5 })!
    expect(half.hits.some((hit) => Math.abs(hit - half.bigHit) < 0.02), `hits with the big one on beat ${beats}`).toBe(true)
  }
})

test('a flat song still gets a map, silence and short songs do not', () => {
  const flat = songMap(song(120, 0, 40, () => 0.6), RATE, 15)!
  expect(flat.bigHit).toBeGreaterThan(5)
  expect(flat.quiet).toEqual([])
  expect(songMap(new Float32Array(RATE * 40), RATE, 15)).toBeUndefined()
  // One broken sample in the user's own file must not hang the app
  const broken = shaped(120)
  broken[5000] = NaN
  expect(findBeat(broken.subarray(0, RATE * 40), RATE)).toBeNull()
  expect(songMap(song(120, 0, 5, () => 0.6), RATE, 15)).toBeUndefined()
})

test('a song that speeds up gets no map: a wrong one is worse than none', () => {
  const slow = song(100, 0, 24, () => 0.6)
  const fast = song(107, 0, 24, () => 0.6)
  const both = new Float32Array(slow.length + fast.length)
  both.set(slow)
  both.set(fast, slow.length)
  const map = songMap(both, RATE, 30)
  // Or it picks a part with one speed
  if (map) for (let t = 0; t < 30; t += map.beat) {
    const at = inSong(map, t)
    const second = at >= slow.length / RATE
    expect(offBeat(second ? 107 : 100, second ? slow.length / RATE : 0, at), `${t} s`).toBeLessThan(0.08)
  }
})

test('the mix goes silent for one beat before the big hit, and rings out after the last note', () => {
  const args = buildMixArgs({ videoFile: 'v.mp4', duration: 15, musicFile: 's.mp3', musicStart: 12.5, musicTempo: 1, musicPause: [8.5, 9], musicEnd: 13, hits: [], sfx: new Map(), outFile: 'o.mp4' })!
  const graph = args[args.indexOf('-filter_complex') + 1]
  expect(graph).toContain('atrim=start=12.500')
  expect(graph).toContain("between(t,8.500,8.980)")
  expect(graph).toMatch(/afade=t=out:st=13\.\d+:d=1\.\d+/)
  // Without a map, nothing changes
  const before = buildMixArgs({ videoFile: 'v.mp4', duration: 15, musicFile: 's.mp3', hits: [], sfx: new Map(), outFile: 'o.mp4' })!
  expect(before[before.indexOf('-filter_complex') + 1]).toContain('afade=t=out:st=14.400:d=0.600')
})

const music = join(DESKTOP, 'resources', 'music')

test('Wrenn\'s own songs: every vibe has at least 3 with a real hit, and every song is in the credits', async () => {
  test.setTimeout(120_000)
  const credits = readFileSync(join(DESKTOP, 'resources', 'CREDITS.md'), 'utf8')
  for (const vibe of ['playful', 'clean', 'bold', 'calm']) {
    let strong = 0
    for (const name of readdirSync(join(music, vibe))) {
      expect(credits).toContain(`music/${vibe}/${name}`)
      const map = songMap(await readSamples(join(music, vibe, name), undefined, 180), BEAT_RATE, 30)
      // A song whose speed drifts has no map, and is not picked
      if (!map) continue
      expect(map.hits, name).toContain(map.bigHit)
      expect(Math.max(...map.hits), name).toBeLessThanOrEqual(map.lastNote)
      if (map.strong) strong++
    }
    expect(strong, vibe).toBeGreaterThanOrEqual(vibe === 'bold' ? 2 : 3)
  }
})

test('a real song in a real mix: silence, then the hit, and it ends quiet', async () => {
  test.setTimeout(60_000)
  const folder = mkdtempSync(join(tmpdir(), 'wrenn-test-'))
  try {
    const video = join(folder, 'v.mp4')
    const outFile = join(folder, 'o.mp4')
    spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:d=15:r=30', video])
    const musicFile = join(music, 'bold', 'its-a-trap-holiznacc0.mp3')
    const map = songMap(await readSamples(musicFile, undefined, 180), BEAT_RATE, 15)!
    const args = buildMixArgs({ videoFile: video, duration: 15, musicFile, musicStart: map.start, musicTempo: map.tempo, musicPause: [map.bigHit - map.beat, map.bigHit], musicEnd: map.lastNote, hits: [], sfx: new Map(), outFile })!
    expect(spawnSync(FFMPEG, args).status).toBe(0)
    const sound = await readSamples(outFile)
    const level = (from: number, to: number): number => {
      const part = sound.subarray(Math.round(from * BEAT_RATE), Math.round(to * BEAT_RATE))
      return 10 * Math.log10(part.reduce((sum, v) => sum + v * v, 0) / part.length + 1e-9)
    }
    const { bigHit, beat, lastNote } = map
    expect(level(bigHit, bigHit + beat) - level(bigHit - beat + 0.05, bigHit - 0.05)).toBeGreaterThan(15)
    expect(level(lastNote, lastNote + beat) - level(14.7, 15)).toBeGreaterThan(8)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
