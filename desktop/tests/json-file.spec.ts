// Wrenn's own small JSON files (settings, own templates...) never lose what's in them.
// Plain functions, no app window.

import { expect, test } from '@playwright/test'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { DISK_FULL, isDiskFull } from '../src/main/diskFull'
import { errorText } from '../src/main/errorText'
import { readJsonFile, writeJsonFile } from '../src/main/jsonFile'
import { makeTempDirs, removeTempDirs, type TestDirs } from './helpers'

let dirs: TestDirs

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(() => {
  removeTempDirs(dirs)
})

test('a file is written whole, with no temp files left', async () => {
  const file = join(dirs.userData, 'new folder', 'a.json')
  expect(await readJsonFile(file)).toBeUndefined()
  await writeJsonFile(file, { a: 1 })
  await Promise.all([1, 2, 3, 4].map((a) => writeJsonFile(file, { a })))
  expect(await readJsonFile(file)).toEqual({ a: expect.any(Number) })
  expect(readdirSync(join(dirs.userData, 'new folder'))).toEqual(['a.json'])
})

test('a broken file is kept as a copy', async () => {
  const file = join(dirs.userData, 'a.json')
  writeFileSync(file, '{ "templates": [ my prompts')
  expect(await readJsonFile(file)).toBeUndefined()
  expect(readFileSync(`${file}.broken`, 'utf8')).toBe('{ "templates": [ my prompts')
})

test("a file that's there but can't be opened is an error, not an empty file", async () => {
  // A folder with the file's name: reading it fails, like a file another program has locked
  const file = join(dirs.userData, 'a.json')
  mkdirSync(file)
  await expect(readJsonFile(file)).rejects.toThrow()
  await expect(writeJsonFile(file, {})).rejects.toThrow()
  expect(readdirSync(dirs.userData)).toEqual(['a.json'])
})

test('a full drive is recognized, from Node and from ffmpeg', () => {
  expect(isDiskFull(Object.assign(new Error('write'), { code: 'ENOSPC' }))).toBe(true)
  expect(isDiskFull(new Error('ffmpeg exited with code 228\nError writing trailer: No space left on device'))).toBe(true)
  expect(isDiskFull(new Error('ffmpeg exited with code 1'))).toBe(false)
  expect(isDiskFull('full')).toBe(false)
  expect(DISK_FULL).toContain('drive is full')
})

test('the error log never holds an API key or the user name', () => {
  const error = new Error('failed with sk-or-v1-0123456789abcdef and AIzaSyA0123456789 in C:\\Users\\lian\\AppData')
  const text = errorText(error, 'C:\\Users\\lian')
  expect(text).toContain('failed with (key) and (key) in ~\\AppData')
  expect(text).not.toContain('0123456789')
  expect(text).not.toContain('lian')
  // Every way the same folder gets written
  const others = errorText('file:///C:/Users/lian/a.js "C:\\\\Users\\\\lian\\\\b" c:\\users\\Lian\\c', 'C:\\Users\\lian')
  expect(others).toBe('file:///~/a.js "~\\\\b" ~\\c')
  expect(errorText('at /Users/lian/x.js', '/Users/lian')).toBe('at ~/x.js')
})
