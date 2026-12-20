// "Edit this video": a video made from a template opens straight in the editor.
// Videos made in the editor don't get the button (they're already edits).

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication
let page: Page

// A finished video in Videos\Wrenn, with its sidecar, like the app saves them
function seedVideo(name: string, kind: 'template' | 'edit', title: string): void {
  const file = join(dirs.output, name)
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x360:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file])
  writeFileSync(`${file}.json`, JSON.stringify({ kind, size: 'square', createdAt: new Date().toISOString(), title }))
}

test.beforeEach(async () => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true })
  seedVideo('made.mp4', 'template', 'Trackr')
  seedVideo('edited.mp4', 'edit', 'Cut')
  ;({ app, page } = await launchApp(dirs, { hideClaude: true }))
  await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  removeTempDirs(dirs)
})

test('a template video opens in the editor from its page', async () => {
  await page.getByRole('button', { name: 'Your videos' }).first().click()
  await page.getByRole('button', { name: /Trackr/ }).click()
  await expect(page.getByRole('heading', { name: /Trackr/ })).toBeVisible()

  await page.getByRole('button', { name: 'Edit this video' }).click()
  await expect(page.getByRole('heading', { name: 'Edit your video' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Video piece 1 of 1/ })).toBeVisible()
  await expect(page.getByLabel('Preview of your video')).toHaveAttribute('src', /made\.mp4/)
})

test('a video made in the editor has no Edit button', async () => {
  await page.getByRole('button', { name: 'Your videos' }).first().click()
  await page.getByRole('button', { name: /Cut/ }).click()
  await expect(page.getByRole('heading', { name: /Cut/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit this video' })).toHaveCount(0)
})
