// Text on screen in the editor (the Text tab): added at the playhead, shown on the preview,
// burned into the saved video only while it's on, in the place picked.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { writeTextAss } from '../src/main/edit/textAss'
import { parseTimeline } from '../src/shared/timeline'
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

const clip = { id: 't', text: 'Hello', at: 1, end: 2, position: 'top', style: 'box', color: '#ffffff' }

test('text: checked like the rest of the timeline', () => {
  const base = { video: [{ id: 'a', start: 0, end: 4 }], voice: [], sound: [], volume: { video: 1, voice: 1, sound: 1 }, duck: true }
  expect(parseTimeline(base, 4).text).toEqual([])
  expect(parseTimeline({ ...base, text: [clip] }, 4).text).toEqual([clip])
  for (const bad of [{ text: '' }, { position: 'corner' }, { color: 'red' }, { end: 0.5 }, { text: 'x'.repeat(200) }]) {
    expect(() => parseTimeline({ ...base, text: [{ ...clip, ...bad }] }, 4)).toThrow()
  }
})

test('text: one style each, in the middle left to right, fading in and out', () => {
  const ass = writeTextAss([clip as never, { ...clip, id: 'u', position: 'bottom', style: 'plain', color: '#ffd60a' } as never], { width: 1080, height: 1920 })
  expect(ass).toContain('PlayResY: 1920')
  expect(ass).toMatch(/Style: T0,Figtree,\d+,&H00FFFFFF/)
  expect(ass).toMatch(/Style: T1,Figtree,\d+,&H000AD6FF/)
  expect(ass).toContain('Dialogue: 0,0:00:01.00,0:00:02.00,T0,,0,0,0,,{\\fad(150,150)}Hello')
})

// How many pixels in a band of rows are far from the plain gray at this time
function busy(file: string, at: number, y: number, h: number): number {
  const raw = join(dirs.root, `band-${Math.random().toString(36).slice(2)}.rgb`)
  ffmpeg(['-y', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', `crop=iw:${h}:0:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw])
  const bytes = readFileSync(raw)
  let far = 0
  for (let i = 0; i < bytes.length; i += 3) if ([0, 1, 2].some((c) => Math.abs(bytes[i + c] - 128) > 40)) far++
  return far
}

test('the Text tab: add text, see it on the preview, and it is saved into the video at the top', async () => {
  test.slow()
  const video = join(dirs.root, 'gray.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()

  await page.getByRole('tab', { name: 'Text' }).click()
  await page.getByRole('button', { name: 'Add text' }).click()
  const box = page.getByRole('textbox', { name: 'Text 1' })
  await box.fill('Hello Wrenn')
  await page.getByRole('radio', { name: 'Top' }).check({ force: true })
  // Shows on the preview while the playhead is inside it (new text starts at the playhead, 0 s)
  await expect(page.getByText('Hello Wrenn', { exact: true }).last()).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Until (seconds)' }).fill('2')
  await page.getByRole('spinbutton', { name: 'Until (seconds)' }).press('Enter')

  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })
  const file = join(dirs.output, readdirSync(dirs.output).find((f) => f.endsWith('.mp4'))!)

  // Top of a wide video: text from 0 to 2 s, nothing after, nothing at the bottom
  expect(busy(file, 1, 30, 40), 'text at the top while on').toBeGreaterThan(300)
  expect(busy(file, 3, 30, 40), 'gone after it ends').toBeLessThan(20)
  expect(busy(file, 1, 280, 40), 'nothing at the bottom').toBeLessThan(20)
})
