// "All 4 sizes" in the editor: one edit, saved once for TikTok, Feed, Square and YouTube.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, watermark: false })
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

test('the editor saves one video for each size', async () => {
  test.slow()
  const video = join(dirs.root, 'clip.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=2:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])

  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await page.getByRole('tab', { name: 'More' }).click()
  await page.getByRole('radio', { name: /All 4 sizes/ }).check({ force: true })
  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 120_000 })
  await expect(page.getByText(/Saved in all 4 sizes/)).toBeVisible()

  const files = readdirSync(dirs.output).filter((f) => f.endsWith('.mp4'))
  expect(files).toHaveLength(4)
  const found = files.map((f) => /(\d{3,4}x\d{3,4})/.exec(ffmpeg(['-i', join(dirs.output, f)], true))![1]).sort()
  expect(found).toEqual(['1080x1080', '1080x1350', '1080x1920', '1920x1080'])
  for (const size of ['reels', 'feed', 'square', 'youtube']) expect(files.some((f) => f.includes(` ${size} `))).toBe(true)
})
