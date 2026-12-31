// Saves of one file run one after another. Plain Node, no app window.

import { expect, test } from '@playwright/test'
import { saveQueue } from '../src/main/saveQueue'
import { sleep } from '../src/main/sleep'

test('a quick save never overtakes a slow one before it', async () => {
  const queue = saveQueue()
  const order: string[] = []
  const slow = queue(async () => {
    await sleep(50)
    order.push('slow')
    return 1
  })
  const quick = queue(async () => {
    order.push('quick')
    return 2
  })
  expect(await Promise.all([slow, quick])).toEqual([1, 2])
  expect(order).toEqual(['slow', 'quick'])
})

test('a save that fails says so, and the next one still runs', async () => {
  const queue = saveQueue()
  const failed = queue(() => Promise.reject(new Error('disk')))
  const next = queue(async () => 'saved')
  await expect(failed).rejects.toThrow('disk')
  expect(await next).toBe('saved')
})
