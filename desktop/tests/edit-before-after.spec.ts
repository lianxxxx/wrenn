// Before and after: right after an edit is saved, one tap on Done switches the player
// between the edit and the original video.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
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

// How long the video in the player is, once it can tell
function playerSeconds(p: Page): Promise<number> {
  return p.locator('video').evaluate(
    (v: HTMLVideoElement) => new Promise<number>((r) => (v.readyState > 0 ? r(v.duration) : v.addEventListener('loadedmetadata', () => r(v.duration))))
  )
}

test('Done after an edit: Original plays the video as it was, Your edit plays the new one', async () => {
  test.slow()
  const video = join(dirs.root, 'clip.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()

  // Cut it in half, so the two are easy to tell apart (3 s and 6 s)
  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await page.getByRole('button', { name: /Video piece 2 of 2/ }).click()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })

  await expect(page.getByRole('radio', { name: 'Your edit' })).toBeChecked()
  expect(await playerSeconds(page)).toBeLessThan(4)

  await page.getByRole('radio', { name: 'Original' }).check({ force: true })
  await expect(page.getByLabel('The original video')).toBeVisible()
  expect(await playerSeconds(page)).toBeGreaterThan(5)

  await page.getByRole('radio', { name: 'Your edit' }).check({ force: true })
  expect(await playerSeconds(page)).toBeLessThan(4)
})

test('a video opened from Your videos has no Before and after', async () => {
  const file = join(dirs.output, 'old.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x360:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file])
  await app.close()
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await page.getByRole('button', { name: 'Your videos' }).first().click()
  await page.getByRole('button', { name: /Video,/ }).first().click()
  await expect(page.getByRole('radio', { name: 'Original' })).toHaveCount(0)
})
