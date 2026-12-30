// "Make it for me": from Home to a started video in a few choices, with the mouse and with the
// keyboard. Also the samples on Home and the pictures on the waiting screen.
// The AI is a stand-in, so nothing costs anything.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'fs'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { join } from 'path'
import { launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings, stopFakeClaude, type TestDirs } from './helpers'

let dirs: TestDirs
let app: ElectronApplication | undefined
let server: Server | undefined

test.beforeEach(() => {
  dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, lookCheck: false })
})

test.afterEach(async () => {
  await stopFakeClaude(dirs)
  await app?.close()
  app = undefined
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  server = undefined
  removeTempDirs(dirs)
})

async function open(options: Parameters<typeof launchApp>[1]): Promise<Page> {
  const launched = await launchApp(dirs, options)
  app = launched.app
  await expect(launched.page.getByRole('heading', { name: /What are we/ })).toBeVisible()
  return launched.page
}

const picture = (name: string): string => makePicture(join(dirs.root, name))
const pick = (page: Page) => page.getByText("Wrenn's pick for you").locator('..')

function brief(): Record<string, unknown> {
  const jobs = join(dirs.userData, 'jobs')
  return JSON.parse(readFileSync(join(jobs, readdirSync(jobs)[0], 'brief.json'), 'utf8'))
}

test('files only: Wrenn picks, a change stays, and the job gets it', async () => {
  const page = await open({ fakeClaude: true })
  await page.getByRole('button', { name: /Make it for me/ }).click()
  const make = page.getByRole('button', { name: 'Make my video' })
  await expect(make).toBeDisabled()
  await expect(page.getByText('Add a link, a folder or some files.')).toBeVisible()

  const files = page.locator('input[type="file"]')
  const logo = picture('my-logo.png')
  await files.setInputFiles(logo)
  await expect(pick(page)).toContainText('Logo reveal')
  await files.setInputFiles([1, 2, 3].map((n) => picture(`screen-${n}.png`)))
  await expect(pick(page)).toContainText('Feature walkthrough')
  await expect(page.getByText('Add your brand name.')).toBeVisible()
  await page.getByLabel('Brand name').fill('Trackr')

  // What the user changes is theirs: more files must not change it back
  await page.getByText('Change', { exact: true }).click()
  await page.getByText('Calm', { exact: true }).click()
  await files.setInputFiles([4, 5, 6].map((n) => picture(`screen-${n}.png`)))
  await expect(pick(page)).toContainText('Showreel')
  await expect(pick(page)).toContainText('Calm')

  await make.click()
  await expect(page.getByRole('heading', { name: 'Making your video' })).toBeVisible()
  await expect(page.getByText('Pictures of your video show up here')).toBeVisible()
  expect(brief()).toMatchObject({ length: '30', vibe: 'calm', brandName: 'Trackr' })
})

test('a link, by keyboard: the video starts without waiting for a second click', async () => {
  server = createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><title>Trackr</title><body style="margin:0;background:#101426;color:#fff"><h1>Track your habits</h1><button style="background:#ff5a1f">Start</button></body>')
  })
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const page = await open({ fakeClaude: true, allowLocalSites: true })

  await page.getByRole('button', { name: /Make it for me/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByLabel('Your website').focus()
  await page.keyboard.type(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
  // No name in this address, so they type one while Wrenn looks at the site
  await page.getByLabel('Brand name').focus()
  await page.keyboard.type('Trackr')
  await expect(page.getByText('Looking at your site.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Make my video' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Looking at your site...' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Making your video' })).toBeVisible({ timeout: 60_000 })
  // Dark page, so a bold video
  expect(brief()).toMatchObject({ vibe: 'bold', size: 'reels', length: '30' })
})

test('its guesses never change what was picked in Templates', async () => {
  const page = await open({ hideClaude: true })
  await page.getByRole('button', { name: /Make from a template/ }).click()
  await page.getByRole('button', { name: /^Showreel/ }).click()
  await page.getByText('Calm', { exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: /Make it for me/ }).click()
  await page.locator('input[type="file"]').setInputFiles(picture('screen.png'))
  await expect(pick(page)).toContainText('Feature walkthrough')
  await nav.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('button', { name: /^Showreel/ }).click()
  await expect(page.getByRole('radio', { name: /Calm/ })).toBeChecked()

  // Going on in Templates takes the files and the pick along, and leaves the rest of the answers there
  await page.getByRole('radio', { name: /No music/ }).check({ force: true })
  await nav.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: /Make it for me/ }).click()
  await page.getByText('Change', { exact: true }).click()
  await page.getByRole('button', { name: 'Music, voice and more' }).click()
  await expect(page.getByRole('radio', { name: /Playful/ })).toBeChecked()
  await expect(page.getByRole('radio', { name: /No music/ })).toBeChecked()
})

test('leaving and coming back keeps the look, and another link drops the old site', async () => {
  const page = await open({ hideClaude: true })
  // The site look answers when the test says so
  const shot = picture('trackr-desktop-1.png')
  await app!.evaluate(({ ipcMain }, path) => {
    ipcMain.removeHandler('grab-site')
    ipcMain.handle('grab-site', (_e, url: string) => {
      if (url.includes('broken')) throw new Error("Wrenn couldn't open that page.")
      return new Promise((resolve) => {
        ;(globalThis as Record<string, unknown>).answer = () => resolve({ url, photos: [{ path, name: 'trackr-desktop-1.png', type: 'image/png', data: new Uint8Array() }], fonts: [], colors: ['#0b1020'], fontFamilies: [] })
      })
    })
  }, shot)
  const start = page.getByRole('button', { name: /Make it for me/ })
  await start.click()
  const link = page.getByLabel('Your website')
  await link.fill('trakcr.app')
  await link.press('Enter')
  await expect(page.getByLabel('Brand name')).toHaveValue('Trakcr')
  await page.getByRole('button', { name: 'Back' }).click()
  await start.click()
  await expect(page.getByText('Looking at your site.', { exact: false })).toBeVisible()
  await app!.evaluate(() => ((globalThis as Record<string, unknown>).answer as () => void)())
  await expect(page.getByText('trackr-desktop-1.png')).toBeVisible()
  await expect(pick(page)).toContainText('Bold')

  // They fix the link: the old pictures and colors go, and the guessed name follows
  await link.fill('broken.app')
  await expect(page.getByText('trackr-desktop-1.png')).toBeHidden()
  await link.press('Enter')
  await expect(page.getByRole('alert')).toContainText("couldn't open that page")
  await expect(page.getByLabel('Brand name')).toHaveValue('Broken')
  await expect(pick(page)).toContainText('Playful')
  // Only a link that won't open: no video, and the button keeps the keyboard
  const make = page.getByRole('button', { name: 'Make my video' })
  await make.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(make).toBeFocused()
  await expect(make).toBeEnabled()
})

test('a site that does not open is no reason to stop when there are files', async () => {
  const page = await open({ fakeClaude: true })
  await page.getByRole('button', { name: /Make it for me/ }).click()
  await page.getByLabel('Your website').fill('http://127.0.0.1:9/')
  await page.getByLabel('Your website').press('Enter')
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 60_000 })
  await page.locator('input[type="file"]').setInputFiles(picture('screen.png'))
  await page.getByLabel('Brand name').fill('Trackr')
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByRole('heading', { name: 'Making your video' })).toBeVisible({ timeout: 60_000 })
})

test('real frames show up while the video is made', async () => {
  const page = await open({ workingClaude: 'review-ok' })
  await page.getByRole('button', { name: /Make it for me/ }).click()
  await page.locator('input[type="file"]').setInputFiles(picture('screen.png'))
  await page.getByLabel('Brand name').fill('Trackr')
  await page.getByRole('button', { name: 'Make my video' }).click()
  await expect(page.getByRole('img', { name: /Your video at/ }).nth(1)).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole('button', { name: 'Fix this' }).or(page.getByRole('button', { name: 'Edit this video' })).first()).toBeVisible({ timeout: 120_000 })
})

test('the samples on Home: still, playing on focus, and never with less motion', async () => {
  const page = await open({ hideClaude: true })
  const card = page.getByRole('button', { name: /^Showreel/ })
  const paused = (): Promise<boolean> => card.locator('video').evaluate((video: HTMLVideoElement) => video.paused)
  expect(await paused()).toBe(true)
  await card.focus()
  await expect.poll(paused).toBe(false)
  await page.getByRole('button', { name: /Make it for me/ }).focus()
  await expect.poll(paused).toBe(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await card.hover()
  await page.waitForTimeout(500)
  expect(await paused()).toBe(true)
  // A click starts that template
  await card.click()
  await expect(page.getByRole('heading', { name: 'How should it look?' })).toBeVisible()
})
