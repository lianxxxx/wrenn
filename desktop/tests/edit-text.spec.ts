// Text on screen in the editor: added at the playhead right on the preview, typed and dragged
// there, shown on the timeline's Text row, and burned into the saved video at the same spot.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { writeTextAss } from '../src/main/edit/textAss'
import { moveTextClip, parseTimeline, placeText, textClipFrom, trimTextClip } from '../src/shared/timeline'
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

const clip = { id: 't', text: 'Hello', at: 1, end: 2, x: 0.5, y: 0.3, style: 'box', color: '#ffffff', size: 'medium' }
const base = { video: [{ id: 'a', start: 0, end: 4 }], voice: [], sound: [], volume: { video: 1, voice: 1, sound: 1 }, duck: true }

test('text: checked like the rest of the timeline', () => {
  expect(parseTimeline(base, 4).text).toEqual([])
  expect(parseTimeline({ ...base, text: [clip] }, 4).text).toEqual([clip])
  for (const bad of [{ text: '' }, { x: 'left' }, { color: 'red' }, { end: 0.5 }, { text: 'x'.repeat(200) }, { size: 'huge' }]) {
    expect(() => parseTimeline({ ...base, text: [{ ...clip, ...bad }] }, 4), JSON.stringify(bad)).toThrow()
  }
})

test('old saved text with top, middle or bottom gets a spot on the frame', () => {
  const { x: _x, y: _y, size: _size, ...old } = clip
  for (const [position, y] of [['top', 0.16], ['middle', 0.5], ['bottom', 0.8]] as const) {
    expect(textClipFrom({ ...old, position })).toEqual({ ...old, x: 0.5, y, size: 'medium' })
    expect(parseTimeline({ ...base, text: [{ ...old, position }] }, 4).text![0]).toMatchObject({ x: 0.5, y })
  }
  expect(textClipFrom({ ...old, position: 'corner' })).toBeNull()
})

test('text stays out of the corners and edges, and snaps to the middle', () => {
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const p = placeText(x, y)
    expect(p.x).toBeGreaterThanOrEqual(0.3)
    expect(p.x).toBeLessThanOrEqual(0.7)
    expect(p.y).toBeGreaterThanOrEqual(0.12)
    expect(p.y).toBeLessThanOrEqual(0.88)
  }
  // On the side, halfway down: may go further out, but not to the edge
  expect(placeText(0, 0.5).x).toBe(0.2)
  expect(placeText(0.49, 0.515)).toEqual({ x: 0.5, y: 0.5 })
  expect(placeText(0.4, 0.4)).toEqual({ x: 0.4, y: 0.4 })
})

test('text moves and changes length on the timeline, inside the video', () => {
  const c = { ...clip, at: 1, end: 2 } as never
  expect(moveTextClip(c, 5, 4)).toMatchObject({ at: 3, end: 4 })
  expect(moveTextClip(c, -2, 4)).toMatchObject({ at: 0, end: 1 })
  expect(trimTextClip(c, 'end', -10, 4)).toMatchObject({ at: 1, end: 1.2 })
  expect(trimTextClip(c, 'end', 10, 4)).toMatchObject({ end: 4 })
  expect(trimTextClip(c, 'start', -5, 4)).toMatchObject({ at: 0, end: 2 })
  expect(trimTextClip(c, 'start', 5, 4)).toMatchObject({ at: 1.8, end: 2 })
})

test('text: placed exactly where it was put, one style each, fading in and out', () => {
  const ass = writeTextAss(
    [clip as never, { ...clip, id: 'u', x: 0.4, y: 0.75, style: 'plain', color: '#ffd60a', size: 'large' } as never],
    { width: 1080, height: 1920 }
  )
  expect(ass).toContain('PlayResY: 1920')
  expect(ass).toMatch(/Style: T0,Figtree,\d+,&H00FFFFFF/)
  expect(ass).toMatch(/Style: T1,Figtree,\d+,&H000AD6FF/)
  expect(ass).toContain('Dialogue: 0,0:00:01.00,0:00:02.00,T0,,0,0,0,,{\\an5\\pos(540,576)\\fad(150,150)}Hello')
  expect(ass).toContain('{\\an5\\pos(432,1440)\\fad(150,150)}Hello')
  // Large is bigger than medium
  const sizeOf = (n: number) => Number(new RegExp(`Style: T${n},Figtree,(\\d+),`).exec(ass)![1])
  expect(sizeOf(1)).toBeGreaterThan(sizeOf(0))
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

async function openGrayVideo(): Promise<void> {
  const video = join(dirs.root, 'gray.mp4')
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video])
  await page.getByRole('button', { name: /Edit my video/ }).click()
  await page.locator('input[type="file"][accept=".mp4,.mov,.webm,.m4v"]').setInputFiles(video)
  await page.getByRole('button', { name: 'Open the editor' }).click()
  await page.getByRole('tab', { name: 'Text' }).click()
}

test('text on the video: type it there, drag it up, shorten it on the timeline, and it is saved where it was put', async () => {
  test.slow()
  await openGrayVideo()
  await page.getByRole('button', { name: 'Add text' }).click()
  // Ready to type right on the video, the placeholder words picked so typing replaces them
  const box = page.getByRole('textbox', { name: 'Text on the video' })
  await expect(box).toBeFocused()
  await page.keyboard.type('Hello Wrenn')
  await expect(box).toHaveValue('Hello Wrenn')
  await expect(page.getByRole('toolbar', { name: 'Text look' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)

  // Drag it from the middle up to a fifth of the way down
  const frame = (await page.getByTestId('video-frame').boundingBox())!
  const text = page.getByTestId('text-on-video').first()
  const from = (await text.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height * 0.35, { steps: 4 })
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height * 0.2, { steps: 4 })
  await page.mouse.up()

  // On the timeline's Text row: 3 seconds long, one Shift+Left on its end makes it 2
  const end = page.getByRole('slider', { name: 'End of text Hello Wrenn' })
  await page.getByRole('button', { name: /^Text Hello Wrenn/ }).click()
  await end.focus()
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(end).toHaveAttribute('aria-valuenow', '2')

  await page.getByRole('button', { name: 'Save my video' }).click()
  await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible({ timeout: 60_000 })
  const file = join(dirs.output, readdirSync(dirs.output).find((f) => f.endsWith('.mp4'))!)

  // A fifth of the way down a 360 tall video is 72: text there from 0 to 2 s, nothing after,
  // and nothing left in the middle where it started
  expect(busy(file, 1, 55, 35), 'text near the top while on').toBeGreaterThan(300)
  expect(busy(file, 3, 55, 35), 'gone after it ends').toBeLessThan(20)
  expect(busy(file, 1, 165, 30), 'not in the middle anymore').toBeLessThan(20)
})

test('the picked text: Delete takes it off, Undo brings it back', async () => {
  await openGrayVideo()
  await page.getByRole('button', { name: 'Add text' }).click()
  await page.keyboard.type('Bye')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('text-on-video')).toHaveCount(1)
  await page.getByTestId('text-on-video').click()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('text-on-video')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Text Bye/ })).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('text-on-video')).toHaveText('Bye')
})

test('the player bar: one row, icon tools with their name and key on hover, text boxes outlined, no empty src', async () => {
  const warnings: string[] = []
  page.on('console', (m) => warnings.push(m.text()))
  await openGrayVideo()

  // Play and the tools sit on one row
  const play = page.getByRole('button', { name: 'Play', exact: true })
  const split = page.getByRole('button', { name: 'Split', exact: true })
  const [a, b] = [(await play.boundingBox())!, (await split.boundingBox())!]
  expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(6)

  // Icon only: the name shows on hover and on keyboard focus
  await expect(split).not.toContainText('Split')
  await split.hover()
  await expect(page.getByRole('tooltip', { name: 'Split (S)' })).toBeVisible()
  await page.mouse.move(0, 0)
  // From Play, Tab skips Undo and Redo (nothing to undo yet) and lands on Split
  await play.focus()
  await page.keyboard.press('Tab')
  await expect(split).toBeFocused()
  await expect(page.getByRole('tooltip', { name: 'Split (S)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeDisabled()

  // Every text has a thin outline; the picked one a stronger one
  await page.getByRole('button', { name: 'Add text' }).click()
  await page.keyboard.press('Escape')
  const text = page.getByTestId('text-on-video')
  const outline = () => text.evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth))
  const thin = await outline()
  expect(thin).toBeGreaterThan(0)
  await text.click()
  expect(await outline()).toBeGreaterThan(thin)

  expect(warnings.filter((w) => w.includes('empty string'))).toEqual([])
})
