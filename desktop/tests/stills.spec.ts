// The look check, without the app window: still pictures from a scene, and which times to pick.
// Stills use the render CLI (same window, seek and screenshot as a real render), so it's a bit slow.

import { expect, test } from '@playwright/test'
import { spawn } from 'child_process'
import { cpSync, existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { stillTimes } from '../src/main/stillTimes'
import { DESKTOP, makeTempDirs, removeTempDirs, RENDER_CLI, type TestDirs } from './helpers'

// In Node, require('electron') gives the path to the Electron program
const ELECTRON: string = require('electron')
const TEST_SCENE = join(DESKTOP, 'src', 'main', 'render', 'test-scene')

let dirs: TestDirs

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(() => {
  removeTempDirs(dirs)
})

// Runs "render-cli <sceneDir> <outDir> --stills 0,0.5,1" and resolves with what it printed
function renderStills(sceneDir: string, outDir: string, times: string): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      ELECTRON,
      [RENDER_CLI, sceneDir, outDir, '--stills', times, `--user-data-dir=${dirs.userData}`],
      { cwd: DESKTOP, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } }
    )
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolvePromise(output) : reject(new Error(`Stills failed (exit ${code}):\n${output}`))
    )
  })
}

// A PNG keeps its width and height in the first chunk (IHDR), at bytes 16 to 24
function pngSize(file: string): { width: number; height: number } {
  const data = readFileSync(file)
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
}

test('stills: one PNG per time, at the scene size', async () => {
  test.slow()
  expect(existsSync(RENDER_CLI), 'Build first: npm test builds the app before running').toBe(true)

  const sceneDir = join(dirs.root, 'scene')
  cpSync(TEST_SCENE, sceneDir, { recursive: true })
  const outDir = join(dirs.root, 'review')

  await renderStills(sceneDir, outDir, '0,0.5,1')

  expect(readdirSync(outDir).sort()).toEqual(['0.0s.png', '0.5s.png', '1.0s.png'])
  for (const name of readdirSync(outDir)) {
    // The test scene is 1080x1920
    expect(pngSize(join(outDir, name))).toEqual({ width: 1080, height: 1920 })
  }
})

test('still times: 6 of them, inside the video, in order', () => {
  const times = stillTimes(30)
  expect(times).toHaveLength(6)
  expect(times[0]).toBeCloseTo(0.3)
  expect(times[5]).toBeCloseTo(29.7)
  for (const t of times) {
    expect(t).toBeGreaterThanOrEqual(0)
    expect(t).toBeLessThan(30)
  }
  expect([...times].sort((a, b) => a - b)).toEqual(times)
  // Evenly spread (each time is rounded to a tenth of a second)
  const gaps = times.slice(1).map((t, i) => t - times[i])
  for (const gap of gaps) expect(Math.abs(gap - gaps[0])).toBeLessThanOrEqual(0.11)
})

test('still times: other counts and short videos', () => {
  expect(stillTimes(15, 3)).toEqual([0.3, 7.5, 14.7])
  expect(stillTimes(60)).toHaveLength(6)
  // Broken lengths give no stills instead of times outside the video
  expect(stillTimes(0)).toEqual([])
  expect(stillTimes(Number.NaN)).toEqual([])
})
