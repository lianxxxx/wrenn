// Phone view: an outline of where a phone app puts its buttons, name and caption over a video.
// First the plain numbers (no window), then the switch on the Done screen and in the editor.

import { expect, test } from '@playwright/test'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { phoneZones, zoneShapeFor } from '../src/shared/safeZones'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings } from './helpers'

test('every zone stays inside the frame', () => {
  for (const shape of ['reels', 'feed'] as const) {
    const zones = phoneZones(shape)
    expect(zones.length).toBeGreaterThan(0)
    for (const z of zones) {
      expect(z.x).toBeGreaterThanOrEqual(0)
      expect(z.y).toBeGreaterThanOrEqual(0)
      expect(z.x + z.w).toBeLessThanOrEqual(1)
      expect(z.y + z.h).toBeLessThanOrEqual(1)
      expect(z.label.trim()).not.toBe('')
    }
  }
})

test('Reels has the buttons column and the caption, wide and square videos have nothing', () => {
  const reels = phoneZones('reels').map((z) => z.id)
  expect(reels).toContain('buttons')
  expect(reels).toContain('caption')
  expect(zoneShapeFor(1080, 1920)).toBe('reels')
  expect(zoneShapeFor(720, 1280)).toBe('reels')
  expect(zoneShapeFor(1080, 1350)).toBe('feed')
  expect(zoneShapeFor(1080, 1080)).toBeNull()
  expect(zoneShapeFor(1920, 1080)).toBeNull()
  expect(zoneShapeFor(0, 0)).toBeNull()
})

// A video in the videos folder with a sidecar that says its size, like Wrenn saves them
function addVideo(dir: string, name: string, size: string, w: number, h: number): void {
  const file = join(dir, name)
  ffmpeg(['-y', '-f', 'lavfi', '-i', `color=c=0x219ebc:s=${w}x${h}:d=2`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file])
  writeFileSync(`${file}.json`, JSON.stringify({ kind: 'template', size, createdAt: new Date().toISOString(), title: name }))
}

test('Done: Phone view shows the outline on a Reels video, and not on a YouTube one', async () => {
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true })
    addVideo(dirs.output, 'tall.mp4', 'reels', 180, 320)
    const { app, page } = await launchApp(dirs, { hideClaude: true })
    try {
      await page.getByRole('button', { name: 'Your videos' }).first().click()
      await page.getByRole('button', { name: /tall.mp4/ }).first().click()
      const toggle = page.getByRole('switch', { name: 'Phone view' })
      await expect(toggle).toHaveAttribute('aria-checked', 'false')
      await expect(page.getByTestId('phone-overlay')).toHaveCount(0)
      await toggle.click()
      await expect(page.getByTestId('phone-overlay')).toBeVisible()
      await expect(page.getByTestId('phone-overlay')).toContainText('Buttons')
      await toggle.click()
      await expect(page.getByTestId('phone-overlay')).toHaveCount(0)
    } finally {
      await app.close()
    }

    // A YouTube video: nothing covers it, so no switch
    addVideo(dirs.output, 'wide.mp4', 'youtube', 320, 180)
    writeFileSync(join(dirs.output, 'tall.mp4.json'), JSON.stringify({ kind: 'template', size: 'reels', createdAt: '2020-01-01T00:00:00.000Z' }))
    const again = await launchApp(dirs, { hideClaude: true })
    try {
      await again.page.getByRole('button', { name: 'Your videos' }).first().click()
      await again.page.getByRole('button', { name: /wide.mp4/ }).first().click()
      await expect(again.page.getByRole('heading', { name: 'wide.mp4' })).toBeVisible()
      await expect(again.page.getByRole('switch', { name: 'Phone view' })).toHaveCount(0)
    } finally {
      await again.app.close()
    }
  } finally {
    removeTempDirs(dirs)
  }
})

test('Editor: Phone view on a tall video', async () => {
  test.slow()
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true, watermark: false })
    const tall = join(dirs.root, 'tall.mp4')
    ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', tall])
    const { app, page } = await launchApp(dirs, { hideClaude: true })
    try {
      await page.getByRole('button', { name: /Edit my video/ }).click()
      await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(tall)
      await page.getByRole('button', { name: 'Open the editor' }).click()
      const toggle = page.getByRole('switch', { name: 'Phone view' })
      await expect(toggle).toBeVisible({ timeout: 30_000 })
      await toggle.click()
      await expect(page.getByTestId('phone-overlay')).toBeVisible()
      await toggle.click()
      await expect(page.getByTestId('phone-overlay')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeTempDirs(dirs)
  }
})
