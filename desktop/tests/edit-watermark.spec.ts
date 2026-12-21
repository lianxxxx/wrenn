// The Wrenn logo on edited videos: the More tab's switch (same setting as Settings), and the
// logo pill drawn by ffmpeg on the last second only. A Wrenn video that still ends with its
// own logo doesn't get a second one.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

async function start(watermark: boolean): Promise<void> {
  seedSettings(dirs, { setupDone: true, watermark })
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
}

test.beforeEach(() => {
  dirs = makeTempDirs()
})

test.afterEach(async () => {
  await app?.close()
  removeTempDirs(dirs)
})

// A plain gray video, so the logo stands out clearly
function makeVideo(file: string): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file])
  return file
}

type Result = { stage: string; message?: string; video?: { filePath: string } }

function runEdit(video: string, end = 4): Promise<Result> {
  const request = {
    video,
    cutPauses: false,
    cleanAudio: false,
    music: 'none',
    vibe: 'calm',
    keepOriginalSound: true,
    look: 'none',
    size: 'keep',
    timeline: { video: [{ id: 'a', start: 0, end }], voice: [], sound: [], volume: { video: 1, voice: 1, sound: 1 }, duck: true }
  }
  return page.evaluate(
    (request) =>
      new Promise<Result>((resolve) => {
        const stop = window.api.onEditEvent((event) => {
          if (event.stage !== 'working') {
            stop()
            resolve({ stage: event.stage, message: event.message, video: event.video })
          }
        })
        window.api.startEdit(request as unknown as Parameters<typeof window.api.startEdit>[0]).catch((error) => {
          stop()
          resolve({ stage: 'refused', message: String(error) })
        })
      }),
    request
  )
}

// How far the pixels in the logo's spot (bottom middle) are from plain gray at this time.
// Gray is 128 in every channel, so 0 means nothing is drawn there.
function logoSpot(file: string, at: number): number {
  const raw = join(dirs.root, `spot-${Math.random().toString(36).slice(2)}.rgb`)
  // The pill sits centered, its bottom at 86% of the height: look at the band above that
  ffmpeg(['-y', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'crop=200:24:220:284', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw])
  const bytes = readFileSync(raw)
  let far = 0
  for (const b of bytes) if (Math.abs(b - 128) > 40) far++
  return far
}

// How wide the logo pill is (in pixels) on the row through its middle, at this time
function pillWidth(file: string, at: number, height: number): number {
  const raw = join(dirs.root, `row-${Math.random().toString(36).slice(2)}.rgb`)
  // The pill is 8% of the shorter side tall, its bottom at 86% of the height
  const row = Math.round((height * 0.86 - Math.min(640, height) * 0.04) / 2) * 2
  ffmpeg(['-y', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', `crop=iw:2:0:${row}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw])
  const bytes = readFileSync(raw)
  let wide = 0
  // Any pixel that is not the plain gray (cream pill, navy letters, the colored tail)
  for (let i = 0; i < bytes.length / 2; i += 3) if ([0, 1, 2].some((c) => Math.abs(bytes[i + c] - 128) > 40)) wide++
  return wide
}

test('the More tab switch is the Settings switch', async () => {
  test.slow()
  await start(true)
  const video = makeVideo(join(dirs.root, 'clip.mp4'))
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await page.getByRole('tab', { name: 'More' }).click()

  const mark = page.getByRole('switch', { name: 'Show the Wrenn watermark' })
  await expect(mark).toHaveAttribute('aria-checked', 'true')
  await mark.click()
  await expect(mark).toHaveAttribute('aria-checked', 'false')
  await expect.poll(() => JSON.parse(readFileSync(join(dirs.userData, 'settings.json'), 'utf8')).watermark).toBe(false)

  await page.getByRole('button', { name: 'Settings' }).first().click()
  await expect(page.getByRole('switch', { name: 'Show the Wrenn watermark' })).toHaveAttribute('aria-checked', 'false')
})

test('switch on: the logo shows on the last second only', async () => {
  test.slow()
  await start(true)
  const result = await runEdit(makeVideo(join(dirs.root, 'clip.mp4')))
  expect(result.stage, result.message).toBe('done')
  const out = result.video!.filePath
  expect(logoSpot(out, 1), 'nothing before the last second').toBeLessThan(20)
  expect(logoSpot(out, 3.9), 'the logo at the end').toBeGreaterThan(500)
  // Keeps its own shape (about 2.6 times as wide as tall: 360 * 0.08 = 28 px tall)
  expect(pillWidth(out, 3.9, 360)).toBeGreaterThan(55)
})

test('switch off: no logo', async () => {
  test.slow()
  await start(false)
  const result = await runEdit(makeVideo(join(dirs.root, 'clip.mp4')))
  expect(result.stage, result.message).toBe('done')
  expect(logoSpot(result.video!.filePath, 3.9)).toBeLessThan(20)
})

test('a Wrenn video that keeps its ending gets no second logo, a cut ending gets one', async () => {
  test.slow()
  await start(true)
  // Stands in for a template video: a sidecar says Wrenn made it
  const made = makeVideo(join(dirs.output, 'made.mp4'))
  writeFileSync(`${made}.json`, JSON.stringify({ kind: 'template', size: 'youtube', createdAt: new Date().toISOString() }))

  const kept = await runEdit(made)
  expect(kept.stage, kept.message).toBe('done')
  expect(logoSpot(kept.video!.filePath, 3.9)).toBeLessThan(20)

  const cut = await runEdit(made, 3)
  expect(cut.stage, cut.message).toBe('done')
  expect(logoSpot(cut.video!.filePath, 2.9)).toBeGreaterThan(500)
})
