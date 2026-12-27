// The editor keeps the user's work: after going to another page, and after closing the app.
// The draft is saved to edit-draft.json in the app's data folder and read back on the next open.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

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

function makeVideo(file: string): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file])
  return file
}

function makeTone(file: string): string {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=2', file])
  return file
}

// Opens the editor with a video, splits it in the middle and adds a voiceover
async function editSomething(video: string, voice: string): Promise<void> {
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await expect(page.getByText('6 s, 640 x 360')).toBeVisible()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()

  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)

  await page.getByLabel('Upload a voiceover').setInputFiles(voice)
  await expect(page.getByRole('button', { name: /voice\.wav, starts at/ })).toBeVisible()
}

// The saved draft file's text, or '' while there is none
function savedDraft(): string {
  const file = join(dirs.userData, 'edit-draft.json')
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

async function backToEditor(): Promise<void> {
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await expect(page.getByRole('heading', { name: 'Upload your video' })).toBeVisible()
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
}

test('keeps the cuts, sounds and open tab after going to another page', async () => {
  test.slow()
  await editSomething(makeVideo(join(dirs.root, 'clip.mp4')), makeTone(join(dirs.root, 'voice.wav')))
  await page.getByRole('tab', { name: 'More' }).click()

  await page.getByRole('button', { name: 'Home' }).first().click()
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  await backToEditor()

  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /voice\.wav, starts at/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'More' })).toHaveAttribute('aria-selected', 'true')
})

test('keeps the edit after closing and opening the app', async () => {
  test.slow()
  await editSomething(makeVideo(join(dirs.root, 'clip.mp4')), makeTone(join(dirs.root, 'voice.wav')))
  // Saved a moment after the change
  await expect.poll(() => savedDraft()).toContain('voice.wav')

  await app.close()
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  await backToEditor()

  await expect(page.getByRole('button', { name: /Video piece \d of 2/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /voice\.wav, starts at/ })).toBeVisible()
  // The preview and the voice play from the user's files again
  await expect(page.getByLabel('Preview of your video')).toHaveAttribute('src', /^wrenn-media:\/\/file\//)
  const ready = await page.getByLabel('Preview of your video').evaluate(
    (v: HTMLVideoElement) => new Promise<number>((r) => (v.readyState > 0 ? r(v.duration) : v.addEventListener('loadedmetadata', () => r(v.duration))))
  )
  expect(ready).toBeGreaterThan(5)
})

test('a change made right before closing is kept', async () => {
  test.slow()
  await editSomething(makeVideo(join(dirs.root, 'clip.mp4')), makeTone(join(dirs.root, 'voice.wav')))
  await expect.poll(savedDraft).toContain('voice.wav')
  const before = savedDraft()
  // Delete the voiceover and close at once, inside the 0.3 seconds before a save
  await page.getByRole('button', { name: /voice\.wav, starts at/ }).click()
  await page.keyboard.press('Delete')
  await app.close()
  expect(savedDraft()).not.toBe(before)
  expect(savedDraft()).not.toContain('voice.wav')
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
})

test('a saved edit whose video was deleted is dropped', async () => {
  test.slow()
  const video = makeVideo(join(dirs.root, 'gone.mp4'))
  await editSomething(video, makeTone(join(dirs.root, 'voice.wav')))
  await expect.poll(() => savedDraft()).toContain('voice.wav')

  await app.close()
  rmSync(video)
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await expect(page.getByRole('heading', { name: 'Upload your video' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open the editor' })).toBeDisabled()
})

test('the media address only plays files of the saved edit', async () => {
  const other = makeTone(join(dirs.root, 'secret.wav'))
  const status = await page.evaluate(
    (path) => fetch(`wrenn-media://file/${encodeURIComponent(path)}`).then((r) => r.status, () => 0),
    other
  )
  expect(status).not.toBe(200)
})
