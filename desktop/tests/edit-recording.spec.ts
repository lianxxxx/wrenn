// A screen recording made in a browser (WebM with no length in the file) opens in the editor,
// and the preview can jump around in it.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { spawnSync } from 'child_process'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { FFMPEG, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

test('a WebM recording with no length opens, and the preview jumps to the middle', async () => {
  // Written to a pipe, so ffmpeg can't go back and fill in the length
  const made = spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-c:v', 'libvpx', '-f', 'webm', 'pipe:1'], { maxBuffer: 100_000_000 })
  const video = join(dirs.root, 'recording.webm')
  writeFileSync(video, made.stdout)

  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await expect(page.getByText('6 s, 640 x 360')).toBeVisible()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()

  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) => (v.seeking ? -1 : v.currentTime))).toBeCloseTo(3, 0)
})
