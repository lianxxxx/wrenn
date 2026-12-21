// Launch pack: next to a finished video, a short looping GIF and WebP for a GitHub README,
// an OG image (1200x630) and a Product Hunt gallery image (1270x760). ffmpeg only.
// First the plan for each file (no window), then for real on a test video, then the Done screen.

import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { clipWindow, LAUNCH_FILES, launchPackJobs, makeLaunchPack } from '../src/main/launchPack'
import { FFMPEG, ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings } from './helpers'

test('the looping clip comes from the middle and never shows the last second (the Wrenn mark)', () => {
  for (const duration of [6, 15, 30, 60]) {
    const { start, length } = clipWindow(duration)
    expect(start).toBeGreaterThanOrEqual(0)
    expect(length).toBeGreaterThan(0)
    expect(length).toBeLessThanOrEqual(6)
    expect(start + length).toBeLessThanOrEqual(duration - 1 + 1e-9)
  }
  // A 15 second video: 6 seconds around the middle
  expect(clipWindow(15)).toEqual({ start: 4, length: 6 })
  // Very short videos still get a clip
  expect(clipWindow(1.5).length).toBeGreaterThan(0)
})

test('four files, at the right sizes, and the images have no added text', () => {
  const jobs = launchPackJobs('in.mp4', 'out', 15)
  expect(jobs.map((j) => j.file)).toEqual(LAUNCH_FILES.map((f) => join('out', f)))
  const og = jobs.find((j) => j.file.endsWith('og-image.png'))!.args.join(' ')
  const ph = jobs.find((j) => j.file.endsWith('product-hunt.png'))!.args.join(' ')
  expect(og).toContain('1200')
  expect(og).toContain('630')
  expect(ph).toContain('1270')
  expect(ph).toContain('760')
  for (const job of jobs) expect(job.args.join(' ')).not.toContain('drawtext')
  const gif = jobs.find((j) => j.file.endsWith('.gif'))!.args.join(' ')
  expect(gif).toContain('palettegen')
  expect(gif).toContain('paletteuse')
  expect(jobs.find((j) => j.file.endsWith('.webp'))!.args).toContain('libwebp_anim')
})

function probe(file: string): string {
  return ffmpeg(['-i', file], true)
}

test('makes the launch pack for real from a tall video', async () => {
  test.slow()
  const dir = mkdtempSync(join(tmpdir(), 'wrenn-pack-'))
  try {
    const video = join(dir, 'clip.mp4')
    ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:d=8:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
    const out = join(dir, 'pack')
    await makeLaunchPack(video, out, FFMPEG)
    expect(readdirSync(out).sort()).toEqual([...LAUNCH_FILES].sort())
    expect(probe(join(out, 'og-image.png'))).toContain('1200x630')
    expect(probe(join(out, 'product-hunt.png'))).toContain('1270x760')
    // Fits in 640 by 640, keeps the shape
    expect(probe(join(out, 'readme.gif'))).toMatch(/360x640/)
    for (const name of LAUNCH_FILES) expect(statSync(join(out, name)).size).toBeLessThan(10 * 1024 * 1024)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a file that is not a video gives a plain message', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wrenn-pack-'))
  try {
    const bad = join(dir, 'bad.mp4')
    writeFileSync(bad, 'not a video')
    await expect(makeLaunchPack(bad, join(dir, 'pack'), FFMPEG)).rejects.toThrow("Couldn't make the launch pack")
    expect(existsSync(join(dir, 'pack'))).toBe(false)

    // A pack that's already there stays when a new try fails, and no half-made folder is left
    const good = join(dir, 'good.mp4')
    ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=3:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', good])
    await makeLaunchPack(good, join(dir, 'pack'), FFMPEG)
    writeFileSync(good, 'broken now')
    await expect(makeLaunchPack(good, join(dir, 'pack'), FFMPEG)).rejects.toThrow("Couldn't make the launch pack")
    expect(readdirSync(join(dir, 'pack')).sort()).toEqual([...LAUNCH_FILES].sort())
    expect(readdirSync(dir).sort()).toEqual(['bad.mp4', 'good.mp4', 'pack'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Done: Make launch pack saves the folder next to the video', async () => {
  test.slow()
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true })
    const file = join(dirs.output, 'Trackr.mp4')
    ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc=s=360x640:d=4:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file])
    writeFileSync(`${file}.json`, JSON.stringify({ kind: 'template', size: 'reels', createdAt: new Date().toISOString(), title: 'Trackr' }))
    const { app, page } = await launchApp(dirs, { hideClaude: true })
    try {
      await page.getByRole('button', { name: 'Your videos' }).first().click()
      await page.getByRole('button', { name: /Trackr/ }).first().click()
      await page.getByRole('button', { name: 'Make launch pack' }).click()
      await expect(page.getByRole('button', { name: 'Open launch pack' })).toBeVisible({ timeout: 60_000 })
      const folder = join(dirs.output, 'Trackr launch pack')
      expect(existsSync(folder)).toBe(true)
      expect(readdirSync(folder).sort()).toEqual([...LAUNCH_FILES].sort())
      // The pack folder isn't a video: the list still has one
      await page.getByRole('button', { name: 'Back to my videos' }).click()
      await expect(page.getByRole('button', { name: /Trackr/ })).toHaveCount(1)
    } finally {
      await app.close()
    }
  } finally {
    removeTempDirs(dirs)
  }
})
