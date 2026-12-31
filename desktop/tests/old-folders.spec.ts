// The weekly clean-up of old job folders. Plain Node, no app window.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { deleteOldFolders } from '../src/main/oldFolders'

let parent: string
test.beforeEach(() => {
  parent = mkdtempSync(join(tmpdir(), 'wrenn-old-'))
})
test.afterEach(() => rmSync(parent, { recursive: true, force: true }))

function folder(name: string, daysOld: number): string {
  const path = join(parent, name)
  mkdirSync(path)
  writeFileSync(join(path, 'brief.json'), '{}')
  const then = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000)
  utimesSync(path, then, then)
  return path
}

test('only folders older than the limit go', async () => {
  const old = folder('old', 8)
  const fresh = folder('fresh', 6)
  await deleteOldFolders(parent)
  expect([existsSync(old), existsSync(fresh)]).toEqual([false, true])
  await deleteOldFolders(parent, () => true, 5)
  expect(existsSync(fresh)).toBe(false)
})

test('a folder that must stay is kept, however old', async () => {
  const mine = folder('keep-me', 400)
  const other = folder('job', 400)
  await deleteOldFolders(parent, (name) => name !== 'keep-me')
  expect([existsSync(mine), existsSync(other)]).toEqual([true, false])
})

test('a parent that is not there is fine', async () => {
  await deleteOldFolders(join(parent, 'nowhere'))
})
