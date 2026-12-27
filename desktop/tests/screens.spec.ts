// The screens around the editor: nothing half-done is lost, slow answers don't move you around,
// and what went wrong is said in plain words. Slow answers come from stand-ins for the main process.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  removeTempDirs(dirs)
})

async function open(): Promise<Page> {
  const launched = await launchApp(dirs, { hideClaude: true })
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

const nav = (page: Page, name: string): Promise<void> =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true }).click()

// A finished video in the (temp) Videos\Wrenn folder, with its sidecar
function seedVideo(name: string, title: string): string {
  const file = join(dirs.output, name)
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x360:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file])
  writeFileSync(`${file}.json`, JSON.stringify({ kind: 'template', size: 'square', createdAt: new Date().toISOString(), title }))
  return file
}

// A video of the user's own in the editor, split in two
async function startAnEdit(page: Page): Promise<void> {
  const video = join(dirs.root, 'holiday.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
}

async function toUploadStep(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /Feature walkthrough/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { name: 'Add your stuff' })).toBeVisible()
}

test('a broken screen says so, and the sidebar and Reload still work', async () => {
  // A saved edit with a broken still: the editor can't draw its More tab
  const video = seedVideo('made.mp4', 'Trackr')
  writeFileSync(
    join(dirs.userData, 'edit-draft.json'),
    JSON.stringify({ videoPath: video, videoName: 'made.mp4', probe: { duration: 4, width: 360, height: 360, hasAudio: false, looks: [null] }, timeline: { video: [{ id: 'a', start: 0, end: 4 }], voice: [], sound: [] }, view: { tab: 'more', time: 0 } })
  )
  const page = await open()
  const breakIt = async (): Promise<void> => {
    await page.getByRole('button', { name: /Edit my video/ }).click()
    await page.getByRole('button', { name: 'Open the editor' }).click()
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
  }
  await breakIt()
  await nav(page, 'Home')
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  await breakIt()
  await page.getByRole('button', { name: 'Reload Wrenn' }).click()
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test('a damaged saved edit is dropped, and Wrenn still opens', async () => {
  const video = seedVideo('made.mp4', 'Trackr')
  writeFileSync(
    join(dirs.userData, 'edit-draft.json'),
    JSON.stringify({ videoPath: video, videoName: 'made.mp4', probe: { duration: 4, width: 360, height: 360, hasAudio: false, looks: [] }, timeline: { video: [null], voice: [], sound: [] } })
  )
  const page = await open()
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await expect(page.getByRole('button', { name: 'Open the editor' })).toBeDisabled()
})

test('a video deleted in its folder leaves the list', async () => {
  const file = seedVideo('made.mp4', 'Trackr')
  const page = await open()
  await expect(page.getByRole('button', { name: /Trackr/ })).toBeVisible()
  await nav(page, 'Your videos')
  await expect(page.getByRole('button', { name: /Trackr/ })).toBeVisible()
  // Let go of the video file first (Windows can't delete a file that's in use)
  await nav(page, 'Settings')
  await expect.poll(() => { try { rmSync(file); return true } catch { return false } }).toBe(true)
  await nav(page, 'Your videos')
  await expect(page.getByText('Nothing here yet.')).toBeVisible()
})

test('a folder that will not open gets a plain message', async () => {
  seedVideo('made.mp4', 'Trackr')
  const page = await open()
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('open-output-folder')
    ipcMain.handle('open-output-folder', () => 'Access is denied.')
  })
  await page.getByRole('button', { name: /Trackr/ }).click()
  await page.getByRole('button', { name: 'Open folder' }).click()
  await expect(page.getByRole('alert')).toContainText("Couldn't open the folder")
})

test('Edit this video, then going somewhere else: you stay where you went', async () => {
  seedVideo('made.mp4', 'Trackr')
  const page = await open()
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('edit-probe')
    ipcMain.handle('edit-probe', () => new Promise((r) => setTimeout(() => r({ duration: 4, width: 360, height: 360, hasAudio: false, looks: [] }), 1500)))
  })
  await page.getByRole('button', { name: /Trackr/ }).click()
  await page.getByRole('button', { name: 'Edit this video' }).click()
  await nav(page, 'Settings')
  await page.waitForTimeout(2000)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})

test('Edit this video asks before it replaces an unfinished edit', async () => {
  seedVideo('made.mp4', 'Trackr')
  const page = await open()
  await startAnEdit(page)
  await nav(page, 'Your videos')
  await page.getByRole('button', { name: /Trackr/ }).click()
  await page.getByRole('button', { name: 'Edit this video' }).click()
  await expect(page.getByText('holiday.mp4', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Keep my edit' }).click()

  await nav(page, 'Home')
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)

  // Yes: the new video opens
  await nav(page, 'Your videos')
  await page.getByRole('button', { name: /Trackr/ }).click()
  await page.getByRole('button', { name: 'Edit this video' }).click()
  await page.getByRole('button', { name: 'Yes, start over' }).click()
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
})

test('Make another after an edit keeps what was typed for a template', async () => {
  test.slow()
  const page = await open()
  await toUploadStep(page)
  await page.getByLabel('Brand name').fill('Trackr')
  await nav(page, 'Home')
  await startAnEdit(page)
  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Make another' }).click()
  await toUploadStep(page)
  await expect(page.getByLabel('Brand name')).toHaveValue('Trackr')
})

test('files Wrenn cannot use are turned down next to their box, and too many files are caught before the start', async () => {
  const page = await open()
  await toUploadStep(page)
  await page.getByLabel('Brand name').fill('Trackr')
  const photos = page.locator('input[type="file"][accept="image/*"]').first()
  const heic = join(dirs.root, 'IMG_0001.heic')
  writeFileSync(heic, 'not a real picture')
  await photos.setInputFiles({ name: 'IMG_0001.heic', mimeType: 'image/heic', buffer: Buffer.from('x') })
  await expect(page.getByText("Wrenn can't use that file type yet. Try a PNG or JPG image.")).toBeVisible()
  await expect(page.getByRole('list', { name: 'Photos and screenshots: chosen files' })).toHaveCount(0)

  const picture = makePicture(join(dirs.root, 'photo.png'))
  await photos.setInputFiles(picture)
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeEnabled()
  for (let i = 0; i < 25; i++) await photos.setInputFiles(picture)
  await expect(page.getByText('You have 26 files. Remove some: 25 is the most.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeDisabled()
})

test('a website link that cannot work is caught under its box', async () => {
  const page = await open()
  await toUploadStep(page)
  await page.getByLabel('Brand name').fill('Trackr')
  const link = page.getByLabel('Your website (optional)')
  await link.fill('my cool app')
  await link.blur()
  await expect(page.getByText("That link doesn't look right.", { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeDisabled()
  await link.fill('trackr.app')
  await expect(page.getByText("That link doesn't look right.", { exact: false })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Make my video' })).toBeEnabled()
})

test('a brand name typed while the release is read is kept', async () => {
  const page = await open()
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('read-github-release')
    ipcMain.handle('read-github-release', () => new Promise((r) => setTimeout(() => r({ repo: 'lian/some-repo', version: 'v1', changes: ['Faster'], url: 'https://github.com/lian/some-repo' }), 1500)))
  })
  await toUploadStep(page)
  await page.getByLabel('GitHub release (optional)').fill('https://github.com/lian/some-repo')
  await page.getByRole('button', { name: 'Read release' }).click()
  await page.getByLabel('Brand name').fill('Trackr')
  await expect(page.getByRole('region', { name: 'From your release' })).toBeVisible()
  await expect(page.getByLabel('Brand name')).toHaveValue('Trackr')
})

test('My own prompt keeps the typed prompt after going to another page', async () => {
  const page = await open()
  await nav(page, 'Templates')
  await page.getByRole('button', { name: /My own prompt/ }).click()
  await page.getByLabel('Template name').fill('Neon launch')
  await page.getByLabel('Your prompt').fill('Open on a black screen.')
  await nav(page, 'Home')
  await nav(page, 'Templates')
  await page.getByRole('button', { name: /My own prompt/ }).click()
  await expect(page.getByLabel('Your prompt')).toHaveValue('Open on a black screen.')
  await page.getByRole('button', { name: 'Save template' }).click()
  await page.getByRole('button', { name: /^Got a prompt|My own prompt/ }).last().click()
  await expect(page.getByLabel('Your prompt')).toHaveValue('')
})

test('See a sample plays the template video, closes with Escape, and can start the template', async () => {
  const page = await open()
  await page.getByRole('button', { name: /Make from a template/ }).click()
  // Every template has a sample, except the one where the user talks
  const buttons = page.getByRole('button', { name: 'See a sample' })
  await expect(buttons).toHaveCount(6)

  await buttons.first().click()
  const box = page.getByRole('dialog', { name: 'Feature walkthrough' })
  await expect(box).toBeVisible()
  await expect.poll(() => box.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(buttons.first()).toBeFocused()

  await buttons.first().click()
  await box.getByRole('button', { name: 'Use this template' }).click()
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
})
