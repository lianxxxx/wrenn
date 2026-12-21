// "Record a demo": Wrenn opens the user's public site out of sight, scrolls down it with a soft
// cursor that moves to buttons and taps them (only a look, never a real click), and saves it
// as a screen recording. First the path math (no window), then a real recording of a test page
// served on 127.0.0.1.

import { expect, test } from '@playwright/test'
import { readdirSync } from 'fs'
import { createServer, type Server } from 'http'
import { type AddressInfo } from 'net'
import { join } from 'path'
import { DEMO_SIZE, demoPath } from '../src/main/siteDemoPath'
import { ffmpeg, launchApp, makeTempDirs, removeTempDirs, seedSettings } from './helpers'

const VIEW = DEMO_SIZE.height

test('the demo starts at the top, ends at the bottom, and never scrolls past it', () => {
  const path = demoPath(VIEW * 5, [])
  expect(path.duration).toBeGreaterThanOrEqual(8)
  expect(path.duration).toBeLessThanOrEqual(20)
  expect(path.at(0).scrollY).toBe(0)
  expect(path.at(path.duration).scrollY).toBeCloseTo(VIEW * 4, 0)
  let last = 0
  for (let t = 0; t <= path.duration; t += 1 / 30) {
    const f = path.at(t)
    expect(f.scrollY).toBeGreaterThanOrEqual(last - 1e-6)
    expect(f.scrollY).toBeLessThanOrEqual(VIEW * 4 + 1e-6)
    last = f.scrollY
  }
})

test('a very long page is cut, so the scroll never gets too fast', () => {
  const path = demoPath(VIEW * 40, [])
  expect(path.duration).toBeLessThanOrEqual(20)
  expect(path.at(path.duration).scrollY).toBeLessThan(VIEW * 10)
})

test('a short page still makes a calm demo of a few seconds, with no scroll', () => {
  const path = demoPath(VIEW / 2, [])
  expect(path.duration).toBeGreaterThanOrEqual(6)
  expect(path.at(path.duration).scrollY).toBe(0)
})

test('the cursor stays away from the corners and the edges, and taps the buttons it visits', () => {
  // Buttons in odd places: one in the top left corner, one in the middle further down
  const targets = [
    { x: 4, y: 4, width: 60, height: 30 },
    { x: 600, y: VIEW * 1.5, width: 160, height: 48 }
  ]
  const path = demoPath(VIEW * 3, targets)
  let taps = 0
  let wasPressed = false
  for (let t = 0; t <= path.duration; t += 1 / 30) {
    const f = path.at(t)
    expect(f.cursorX).toBeGreaterThanOrEqual(DEMO_SIZE.width * 0.1)
    expect(f.cursorX).toBeLessThanOrEqual(DEMO_SIZE.width * 0.9)
    expect(f.cursorY).toBeGreaterThanOrEqual(VIEW * 0.1)
    expect(f.cursorY).toBeLessThanOrEqual(VIEW * 0.9)
    expect(f.press).toBeGreaterThanOrEqual(0)
    expect(f.press).toBeLessThanOrEqual(1)
    if (f.press > 0 && !wasPressed) taps++
    wasPressed = f.press > 0
  }
  expect(taps).toBeGreaterThanOrEqual(1)
  // Same time, same frame: the recording can be made again exactly
  expect(path.at(3.3)).toEqual(demoPath(VIEW * 3, targets).at(3.3))
})

function servePage(): Promise<{ server: Server; url: string }> {
  const html = `<!doctype html><html><head><title>Demo test</title>
<style>body{margin:0;font-family:sans-serif}section{height:800px;display:flex;align-items:center;justify-content:center;font-size:48px}
section:nth-child(odd){background:#8ECAE6}section:nth-child(even){background:#FFF8EC}
#cookie-banner{position:fixed;bottom:0;left:0;right:0;height:120px;background:#D62828;color:white}</style></head>
<body><section><button>Start free</button></section><section>Two</section><section><a href="/x">Pricing</a></section><section>Four</section>
<div id="cookie-banner">We use cookies</div></body></html>`
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/` })))
}

test('Record a demo: makes a recording of the page and adds it to the uploads', async () => {
  test.setTimeout(150_000)
  const { server, url } = await servePage()
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true })
    const { app, page } = await launchApp(dirs, { hideClaude: true, allowLocalSites: true })
    try {
      await page.getByRole('button', { name: /Make from a template/ }).click()
      await page.getByRole('button', { name: /Feature walkthrough/ }).click()
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByLabel('Your website (optional)').fill(url)
      await page.getByRole('button', { name: 'Record a demo' }).click()
      await expect(page.getByText('Added a demo video of your site.')).toBeVisible({ timeout: 120_000 })

      const grabs = join(dirs.userData, 'grabs')
      const folder = join(grabs, readdirSync(grabs)[0])
      const video = readdirSync(folder).find((n) => n.endsWith('-demo.mp4'))!
      expect(video).toBeTruthy()
      const info = ffmpeg(['-i', join(folder, video)], true)
      expect(info).toContain('h264')
      expect(info).toContain(`${DEMO_SIZE.width}x${DEMO_SIZE.height}`)
      const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(info)!
      const seconds = Number(h) * 3600 + Number(m) * 60 + Number(s)
      expect(seconds).toBeGreaterThanOrEqual(6)
      expect(seconds).toBeLessThanOrEqual(21)
    } finally {
      await app.close()
    }
  } finally {
    removeTempDirs(dirs)
    server.close()
  }
})

test('Record a demo turns down pages on this computer or the home network', async () => {
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true })
    const { app, page } = await launchApp(dirs, { hideClaude: true })
    try {
      const message = await page.evaluate(async () => {
        try {
          await (window as unknown as { api: { recordSiteDemo: (u: string) => Promise<unknown> } }).api.recordSiteDemo('http://192.168.1.1/')
          return 'no error'
        } catch (e) {
          return String(e)
        }
      })
      expect(message).toContain('Wrenn can only open public websites')
    } finally {
      await app.close()
    }
  } finally {
    removeTempDirs(dirs)
  }
})
