// Frames the GPU fails on: Wrenn moves the time a tiny bit and tries again. No window needed.

import { expect, test } from '@playwright/test'
import { NUDGES, withNudge } from '../src/main/render/nudge'

const glitch = (): Error => new Error('UnknownVizError')

test('a frame that works is taken once, at its exact time', async () => {
  const times: number[] = []
  expect(await withNudge(1.5, async (t) => (times.push(t), 'picture'))).toBe('picture')
  expect(times).toEqual([1.5])
})

test('a GPU glitch: tries again a tiny bit to the side', async () => {
  const times: number[] = []
  const picture = await withNudge(4.5, async (t) => {
    times.push(t)
    if (times.length < 4) throw glitch()
    return 'picture'
  })
  expect(picture).toBe('picture')
  expect(times).toEqual([4.5, 4.5, 4.502, 4.505])
})

test('never before the start, and never as far as the next frame', async () => {
  const times: number[] = []
  await expect(withNudge(0, async (t) => { times.push(t); throw glitch() })).rejects.toThrow('UnknownVizError')
  expect(times).toHaveLength(NUDGES.length)
  for (const t of times) expect(t).toBeGreaterThanOrEqual(0)
  for (const n of NUDGES) expect(Math.abs(n)).toBeLessThan(1 / 60)
})

test('a cancel or a broken scene is not tried again', async () => {
  let tries = 0
  await expect(withNudge(1, async () => { tries++; throw new Error('Render cancelled') })).rejects.toThrow('Render cancelled')
  expect(tries).toBe(1)
})
