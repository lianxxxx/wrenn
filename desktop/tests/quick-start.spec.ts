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

test('a site that does not open says so, and files still work', async () => {
  const page = await open({ fakeClaude: true })
  await page.getByRole('button', { name: /Make it for me/ }).click()
  await page.getByLabel('Your website').fill('http://127.0.0.1:9/')
  await page.getByLabel('Your website').press('Enter')
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Show Wrenn what you have' })).toBeVisible()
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
