// The speech model download (subtitles/model.ts), no window. A tiny server on 127.0.0.1 stands in
// for Hugging Face with two small made-up files, so nothing is downloaded from the internet.

import { expect, test } from '@playwright/test'
import { createHash } from 'crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { tmpdir } from 'os'
import { join } from 'path'
import { makeDownloader, type ModelFile } from '../src/main/subtitles/model'

const one = Buffer.from('the first file, a little config\n'.repeat(50))
const two = Buffer.alloc(300_000, 7)
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')
const FILES: ModelFile[] = [
  { name: 'config.json', bytes: one.length, sha256: sha(one) },
  { name: 'onnx/model.onnx', bytes: two.length, sha256: sha(two) }
]

let dir: string
let server: Server
let baseUrl: string
// How many times each file was asked for
let asked: Record<string, number>
// Return a broken copy (same size, other bytes) of a file this many times first
let broken: Record<string, number>
// Wait this long before answering, so a test can start a second caller or cancel
let delayMs: number

test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'wrenn-model-'))
  asked = {}
  broken = {}
  delayMs = 0
  server = createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? '').replace(/^\/model\//, ''))
    const file = { 'config.json': one, 'onnx/model.onnx': two }[name]
    if (!file) return void res.writeHead(404).end()
    asked[name] = (asked[name] ?? 0) + 1
    const body = (broken[name] ?? 0) > 0 ? Buffer.alloc(file.length, 1) : file
    if (broken[name]) broken[name]--
    setTimeout(() => res.writeHead(200, { 'Content-Length': body.length }).end(body), delayMs)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/model`
})

test.afterEach(async () => {
  await new Promise((resolve) => server.close(resolve))
  rmSync(dir, { recursive: true, force: true })
})

const downloader = (): ReturnType<typeof makeDownloader> => makeDownloader({ files: FILES, baseUrl, dir: () => dir, label: 'Test model', retryMs: 1 })

test('downloads every file, checks it, and is ready after', async () => {
  const d = downloader()
  expect(await d.ready()).toBe(false)
  let last = 0
  await d.ensure((p) => (last = p))
  expect(last).toBe(1)
  expect(await d.ready()).toBe(true)
  expect(readFileSync(join(dir, 'onnx', 'model.onnx')).equals(two)).toBe(true)
  // Ready means no second download
  await d.ensure(() => {})
  expect(asked).toEqual({ 'config.json': 1, 'onnx/model.onnx': 1 })
})

test('a file that fails the SHA-256 check is deleted and downloaded again', async () => {
  broken['onnx/model.onnx'] = 2
  const d = downloader()
  await d.ensure(() => {})
  expect(asked['onnx/model.onnx']).toBe(3)
  expect(readFileSync(join(dir, 'onnx', 'model.onnx')).equals(two)).toBe(true)
  expect(readdirSync(join(dir, 'onnx'))).toEqual(['model.onnx'])
})

test('a file that never passes the check gives a plain message and is never kept', async () => {
  broken['onnx/model.onnx'] = 99
  const d = downloader()
  await expect(d.ensure(() => {})).rejects.toThrow("Wrenn couldn't get the speech model. Check your internet and try again.")
  expect(existsSync(join(dir, 'onnx', 'model.onnx'))).toBe(false)
  expect(existsSync(join(dir, 'onnx', 'model.onnx.part'))).toBe(false)
  expect(await d.ready()).toBe(false)
})

test('a broken file already on disk with the right size is found and replaced', async () => {
  const d = downloader()
  await d.ensure(() => {})
  // Same size, other bytes (a disk error, or an older Wrenn that didn't check)
  writeFileSync(join(dir, 'onnx', 'model.onnx'), Buffer.alloc(two.length, 3))
  rmSync(join(dir, 'wrenn-checked.json'))
  expect(await d.ready()).toBe(false)
  await d.ensure(() => {})
  expect(readFileSync(join(dir, 'onnx', 'model.onnx')).equals(two)).toBe(true)
  // The good config.json was checked, not downloaded again
  expect(asked).toEqual({ 'config.json': 1, 'onnx/model.onnx': 2 })
})

test('two callers at the same time share one download', async () => {
  delayMs = 200
  const d = downloader()
  const progress: number[][] = [[], []]
  await Promise.all([d.ensure((p) => progress[0].push(p)), d.ensure((p) => progress[1].push(p))])
  expect(asked).toEqual({ 'config.json': 1, 'onnx/model.onnx': 1 })
  expect(progress[0].at(-1)).toBe(1)
  expect(progress[1].at(-1)).toBe(1)
  expect(await d.ready()).toBe(true)
})

test('one caller cancels, the other still gets the model; the last one to cancel stops it', async () => {
  delayMs = 300
  const d = downloader()
  const stop = new AbortController()
  const first = d.ensure(() => {}, stop.signal)
  const second = d.ensure(() => {})
  setTimeout(() => stop.abort(), 50)
  await expect(first).rejects.toThrow('Cancelled')
  await second
  expect(await d.ready()).toBe(true)

  // Alone and cancelled: the download stops and nothing is ready
  rmSync(dir, { recursive: true, force: true })
  const alone = new AbortController()
  const third = d.ensure(() => {}, alone.signal)
  setTimeout(() => alone.abort(), 50)
  await expect(third).rejects.toThrow('Cancelled')
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(await d.ready()).toBe(false)
})
