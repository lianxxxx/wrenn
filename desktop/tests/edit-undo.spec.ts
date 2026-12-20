// Undo and redo in the editor: Ctrl+Z, Ctrl+Shift+Z (or Ctrl+Y), and the two buttons.
// Cuts, sounds and the More tab's picks all go back and forward.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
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
  const video = join(dirs.root, 'clip.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=6:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

async function splitInMiddle(): Promise<void> {
  const box = (await page.getByTestId('ruler').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.keyboard.press('s')
}

const pieces = (): ReturnType<Page['getByRole']> => page.getByRole('button', { name: /^Video piece / })

test('Ctrl+Z undoes a split, Ctrl+Shift+Z and Ctrl+Y bring it back', async () => {
  const undo = page.getByRole('button', { name: 'Undo' })
  const redo = page.getByRole('button', { name: 'Redo' })
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()

  await splitInMiddle()
  await expect(pieces()).toHaveCount(2)
  await expect(undo).toBeEnabled()

  await page.keyboard.press('Control+z')
  await expect(pieces()).toHaveCount(1)
  await expect(redo).toBeEnabled()

  await page.keyboard.press('Control+Shift+z')
  await expect(pieces()).toHaveCount(2)

  await page.keyboard.press('Control+z')
  await expect(pieces()).toHaveCount(1)
  await page.keyboard.press('Control+y')
  await expect(pieces()).toHaveCount(2)
})

test('the buttons undo and redo, and a new change clears redo', async () => {
  await splitInMiddle()
  await expect(pieces()).toHaveCount(2)
  // Wait a moment, so the next change is its own step
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: /Video piece 2 of 2/ }).click()
  await page.keyboard.press('Delete')
  await expect(pieces()).toHaveCount(1)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(pieces()).toHaveCount(2)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(pieces()).toHaveCount(1)
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(pieces()).toHaveCount(2)

  // A new change: there's nothing to redo any more
  await page.waitForTimeout(700)
  await page.getByRole('tab', { name: 'More' }).click()
  await page.getByRole('radio', { name: /Warm/ }).check({ force: true })
  await expect(page.getByRole('button', { name: 'Redo' })).toBeDisabled()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('radio', { name: /None/ })).toBeChecked()
  await expect(pieces()).toHaveCount(2)
})
