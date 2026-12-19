// "Made with Wrenn": a small label on the last second of the video, under the ending text.
// It's drawn into the scene page at render time, so it works for every template and every AI.

import { expect, test } from '@playwright/test'
import { spawn } from 'child_process'
import { cpSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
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

  const same = (name: string): boolean => readFileSync(join(plain, name)).equals(readFileSync(join(marked, name)))
  expect(same('1.0s.png'), 'no label before the last second').toBe(true)
  expect(same('4.9s.png'), 'the label shows at the end').toBe(false)
})
