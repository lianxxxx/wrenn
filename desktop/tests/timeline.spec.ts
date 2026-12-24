// The editor's timeline: split, delete, trim and move, and the checks the main process runs
// on a timeline the screen sends. Pure functions, no window, so these are fast.

import { expect, test } from '@playwright/test'
import {
  clipsFromKeep,
  deleteClip,
  locate,
  moveAudio,
  parseTimeline,
  playbackStep,
  splitAudio,
  splitVideo,
  timelineLength,
  toTimeline,
  trimAudio,
  trimVideo,
  type AudioClip,
  type VideoClip
} from '../src/shared/timeline'

let n = 0
const id = (): string => `n${++n}`

const two: VideoClip[] = [
  { id: 'a', start: 0, end: 4 },
  { id: 'b', start: 6, end: 10 }
]

test.describe('video track', () => {
  test('length is the pieces added up', () => {
    expect(timelineLength(two)).toBe(8)
    expect(timelineLength([])).toBe(0)
  })

  test('locate finds the piece under the playhead, and where in the video file that is', () => {
    expect(locate(two, 1)).toEqual({ index: 0, offset: 1, source: 1 })
    expect(locate(two, 5)).toEqual({ index: 1, offset: 1, source: 7 })
    // The very end is the end of the last piece
    expect(locate(two, 8)).toEqual({ index: 1, offset: 4, source: 10 })
    expect(locate([], 1)).toBeNull()
  })

  test('toTimeline turns a time in the file back into a time on the timeline', () => {
    expect(toTimeline(two, 1, 7)).toBe(5)
    expect(toTimeline(two, 0, 2)).toBe(2)
  })

  test('split at the playhead makes two pieces that play the same', () => {
    const split = splitVideo(two, 5, id)
    expect(split.map((c) => [c.start, c.end])).toEqual([
      [0, 4],
      [6, 7],
      [7, 10]
    ])
    expect(split[1].id).toBe('b')
    expect(split[2].id).not.toBe('b')
    expect(timelineLength(split)).toBe(8)
  })

  test('split right on an edge does nothing (no tiny pieces)', () => {
    expect(splitVideo(two, 4, id)).toBe(two)
    expect(splitVideo(two, 4.05, id)).toBe(two)
    expect(splitVideo(two, 0, id)).toBe(two)
    expect(splitVideo(two, 8, id)).toBe(two)
  })

  test('delete takes a piece out, but never the last one', () => {
    expect(deleteClip(two, 'a').map((c) => c.id)).toEqual(['b'])
    const one = deleteClip(two, 'a')
    expect(deleteClip(one, 'b')).toBe(one)
    expect(deleteClip(two, 'missing')).toBe(two)
  })

  test('trim moves one end, inside the file and never shorter than a tenth of a second', () => {
    expect(trimVideo(two, 'a', 'start', 1, 10)[0]).toEqual({ id: 'a', start: 1, end: 4 })
    expect(trimVideo(two, 'a', 'start', -3, 10)[0].start).toBe(0)
    expect(trimVideo(two, 'a', 'start', 9, 10)[0].start).toBeCloseTo(3.9)
    expect(trimVideo(two, 'b', 'end', -1, 10)[1]).toEqual({ id: 'b', start: 6, end: 9 })
    expect(trimVideo(two, 'b', 'end', 5, 10)[1].end).toBe(10)
    expect(trimVideo(two, 'b', 'end', -9, 10)[1].end).toBeCloseTo(6.1)
  })

  test('cut pauses: the pieces to keep become the video track', () => {
    const clips = clipsFromKeep([{ start: 0, end: 2.15 }, { start: 3.85, end: 6 }], id)
    expect(clips.map((c) => [c.start, c.end])).toEqual([
      [0, 2.15],
      [3.85, 6]
    ])
    expect(new Set(clips.map((c) => c.id)).size).toBe(2)
  })

  test('playback: at the end of a piece it jumps to the next one, then stops', () => {
    expect(playbackStep(two, 0, 2)).toEqual({ index: 0 })
    expect(playbackStep(two, 0, 4)).toEqual({ index: 1, seek: 6 })
    // The video played on into the cut part: jump
    expect(playbackStep(two, 0, 5)).toEqual({ index: 1, seek: 6 })
    expect(playbackStep(two, 1, 10)).toEqual({ ended: true })
    // Pieces that touch (after a split): no jump, so no hitch
    const touching = [{ id: 'a', start: 0, end: 2 }, { id: 'b', start: 2, end: 4 }]
    expect(playbackStep(touching, 0, 1.99)).toEqual({ index: 1 })
    // Before the piece starts (it was trimmed): go to its start
    expect(playbackStep(two, 1, 4.5)).toEqual({ index: 1, seek: 6 })
  })
})

const voice: AudioClip = { id: 'v', kind: 'voice', file: 'C:\\v.wav', name: 'v.wav', at: 2, start: 1, end: 3, length: 5 }

test.describe('sound tracks', () => {
  test('move never goes before the start', () => {
    expect(moveAudio(voice, 5).at).toBe(5)
    expect(moveAudio(voice, -2).at).toBe(0)
  })

  test('split makes two halves that play the same, and leaves other clips alone', () => {
    const other = { ...voice, id: 'other' }
    const split = splitAudio([voice, other], 'v', 2.5, id)
    expect(split.map((c) => [c.at, c.start, c.end])).toEqual([
      [2, 1, 1.5],
      [2.5, 1.5, 3],
      [2, 1, 3]
    ])
    expect(split[0].id).toBe('v')
    expect(new Set(split.map((c) => c.id)).size).toBe(3)
    expect(split[1].file).toBe(voice.file)
  })

  test('split off the clip, on its edge, or with a missing clip does nothing', () => {
    const clips = [voice]
    for (const t of [0, 2, 2.05, 3.95, 4, 9]) expect(splitAudio(clips, 'v', t, id)).toBe(clips)
    expect(splitAudio(clips, 'missing', 3, id)).toBe(clips)
  })

  test('trimming the start keeps the sound where it was in time', () => {
    const t = trimAudio(voice, 'start', 0.5)
    expect([t.at, t.start, t.end]).toEqual([2.5, 1.5, 3])
    // Can't go before the start of the file
    expect(trimAudio(voice, 'start', -3).start).toBe(0)
    // Can't go before 0 on the timeline either
    const early = { ...voice, at: 0.5 }
    const e = trimAudio(early, 'start', -1)
    expect([e.at, e.start]).toEqual([0, 0.5])
  })

  test('trimming the end stays inside the file', () => {
    expect(trimAudio(voice, 'end', 1).end).toBe(4)
    expect(trimAudio(voice, 'end', 9).end).toBe(5)
    expect(trimAudio(voice, 'end', -9).end).toBeCloseTo(1.1)
  })
})

test.describe('checking a timeline from the screen', () => {
  const good = {
    video: [{ id: 'a', start: 0, end: 4 }],
    voice: [voice],
    sound: [{ ...voice, id: 's', kind: 'music' }],
    volume: { video: 1, voice: 0.8, sound: 0.5 },
    duck: true
  }

  test('a good timeline passes, cleaned up', () => {
    const t = parseTimeline(good, 10)
    expect(t.video).toEqual([{ id: 'a', start: 0, end: 4 }])
    expect(t.voice[0].file).toBe('C:\\v.wav')
    expect(t.sound[0].kind).toBe('music')
    expect(t.volume).toEqual({ video: 1, voice: 0.8, sound: 0.5 })
    expect(t.duck).toBe(true)
  })

  test('bad numbers and shapes get a plain message', () => {
    const bad = [
      null,
      { ...good, video: [] },
      { ...good, video: [{ id: 'a', start: 2, end: 1 }] },
      { ...good, video: [{ id: 'a', start: 0, end: 99 }] },
      { ...good, video: [{ id: 'a', start: Number.NaN, end: 1 }] },
      // Clamped to the file's end, nothing is left
      { ...good, video: [{ id: 'a', start: 10, end: 10.05 }] },
      { ...good, voice: [{ ...voice, at: -1 }] },
      { ...good, voice: [{ ...voice, end: 9 }] },
      { ...good, voice: [{ ...voice, file: 3 }] },
      { ...good, sound: [{ ...voice, kind: 'other' }] },
      { ...good, volume: { video: 5, voice: 1, sound: 1 } },
      { ...good, video: Array.from({ length: 2001 }, () => ({ id: 'x', start: 0, end: 1 })) }
    ]
    for (const b of bad) expect(() => parseTimeline(b, 10), JSON.stringify(b)?.slice(0, 80)).toThrow(/again/)
  })
})
