// "Made with Wrenn": a small label on the last second of the video, under the ending text.
// It's drawn into the scene page at render time, so it works for every template and every AI.

import { expect, test } from '@playwright/test'
import { spawn } from 'child_process'
import { cpSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { inflateSync } from 'zlib'
import { MARK_SECONDS, watermarkOpacity } from '../src/main/render/watermark'
import { DESKTOP, makeTempDirs, removeTempDirs, RENDER_CLI, type TestDirs } from './helpers'

const ELECTRON: string = require('electron')
const TEST_SCENE = join(DESKTOP, 'src', 'main', 'render', 'test-scene')

let dirs: TestDirs

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(() => {
  removeTempDirs(dirs)
})

test('watermark: hidden until the last second, then fades in', () => {
  // A 5 second video
  expect(watermarkOpacity(0, 5)).toBe(0)
  expect(watermarkOpacity(3.9, 5)).toBe(0)
  expect(watermarkOpacity(5 - MARK_SECONDS, 5)).toBe(0)
  expect(watermarkOpacity(5 - MARK_SECONDS + 0.1, 5)).toBeGreaterThan(0)
  expect(watermarkOpacity(4.9, 5)).toBe(1)
})

test('watermark: a very short video still shows it at the end', () => {
  expect(watermarkOpacity(0.9, 1)).toBe(1)
})

// Reads an 8-bit RGB or RGBA PNG (Electron's toPNG writes RGB) into raw pixels, no extra package
function readPng(file: string): { width: number; height: number; bytes: number; pixels: Buffer } {
  const data = readFileSync(file)
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  // Color type 2 is RGB (3 bytes a pixel), 6 is RGBA (4)
  const bytes = data[25] === 6 ? 4 : 3
  const chunks: Buffer[] = []
  for (let at = 8; at < data.length; ) {
    const length = data.readUInt32BE(at)
    if (data.toString('ascii', at + 4, at + 8) === 'IDAT') chunks.push(data.subarray(at + 8, at + 8 + length))
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const row = width * bytes
  const pixels = Buffer.alloc(row * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const value = raw[y * (row + 1) + 1 + x]
      const left = x >= bytes ? pixels[y * row + x - bytes] : 0
      const up = y > 0 ? pixels[(y - 1) * row + x] : 0
      const upLeft = x >= bytes && y > 0 ? pixels[(y - 1) * row + x - bytes] : 0
      let add = 0
      if (filter === 1) add = left
      else if (filter === 2) add = up
      else if (filter === 3) add = (left + up) >> 1
      else if (filter === 4) {
        const p = left + up - upLeft
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - upLeft)
        add = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
      }
      pixels[y * row + x] = (value + add) & 0xff
    }
  }
  return { width, height, bytes, pixels }
}

// How many pixels clearly differ between two stills, in the strip where the label sits
// (centered, 14% up from the bottom). Tiny render noise doesn't count.
function labelAreaChanges(a: string, b: string): number {
  const one = readPng(a)
  const two = readPng(b)
  let changed = 0
  const top = Math.round(one.height * 0.78)
  const bottom = Math.round(one.height * 0.88)
  for (let y = top; y < bottom; y++) {
    for (let x = Math.round(one.width * 0.25); x < Math.round(one.width * 0.75); x++) {
      const i = (y * one.width + x) * one.bytes
      const diff = Math.abs(one.pixels[i] - two.pixels[i]) + Math.abs(one.pixels[i + 1] - two.pixels[i + 1]) + Math.abs(one.pixels[i + 2] - two.pixels[i + 2])
      if (diff > 60) changed++
    }
  }
  return changed
}

function stills(sceneDir: string, outDir: string, times: string, watermark: boolean): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const args = [RENDER_CLI, sceneDir, outDir, '--stills', times, `--user-data-dir=${dirs.userData}`]
    if (watermark) args.push('--watermark')
    const child = spawn(ELECTRON, args, { cwd: DESKTOP, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`Stills failed (exit ${code}):\n${output}`))))
  })
}

test('watermark: drawn on the last second only, and only when asked', async () => {
  test.slow()
  expect(existsSync(RENDER_CLI), 'Build first: npm test builds the app before running').toBe(true)

  const sceneDir = join(dirs.root, 'scene')
  cpSync(TEST_SCENE, sceneDir, { recursive: true })
  const plain = join(dirs.root, 'plain')
  const marked = join(dirs.root, 'marked')

  // The test scene is 5 seconds long
  await stills(sceneDir, plain, '1,4.9', false)
  await stills(sceneDir, marked, '1,4.9', true)

  const changes = (name: string): number => labelAreaChanges(join(plain, name), join(marked, name))
  expect(changes('1.0s.png'), 'no label before the last second').toBeLessThan(50)
  expect(changes('4.9s.png'), 'the label shows at the end').toBeGreaterThan(1000)
})
