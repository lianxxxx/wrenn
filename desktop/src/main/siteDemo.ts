// "Record a demo": a screen recording of the user's website, made without their screen.
//
// 1. Same checks and the same locked-down hidden window as "Grab from my site" (siteGrab/window.ts):
//    public sites only, its own wiped session, no popups, downloads or permissions.
// 2. Open the page at 1280x800, hide cookie banners, add a soft cursor drawn by Wrenn.
// 3. Step through the demo frame by frame (siteDemoPath.ts): scroll, move the cursor, take a
//    picture, send it to ffmpeg. Like the video render, so it's smooth even on a slow computer.
//    The cursor only shows a tap. Wrenn never really clicks: a click could open a login,
//    buy something or leave the page.
// 4. Save "<site>-demo.mp4" in userData/grabs/<id>/. The screen adds it like an uploaded recording.

import { spawn } from 'child_process'
import { once } from 'events'
import { mkdir, readFile, rm } from 'fs/promises'
import { join } from 'path'
import type { WebContents } from 'electron'

import type { GrabbedFile } from '../preload'
import { getFfmpegPath } from './render/render'
import { namePart } from './siteGrab/files'
import { cdp, openPage, SETTLE_MS } from './siteGrab/page'
import { withGrabWindow, type GrabRun } from './siteGrab/window'
import { sleep } from './sleep'
import { DEMO_FPS, DEMO_SIZE, demoPath, type DemoTarget } from './siteDemoPath'

// Loading (30 s at most), up to 20 seconds of frames, and the encode
const DEMO_TIMEOUT_MS = 180_000

// Runs once in the page after it loads: hides cookie and consent banners, turns off smooth
// scrolling (each frame sets its own scroll), adds Wrenn's cursor, and reads the page height and
// where the buttons and links are. Plain JavaScript in a string: nothing from Node goes in there.
const PREPARE = `(() => {
  const banner = /cookie|consent|gdpr|onetrust|didomi|cookiebot|\\bcmp\\b/i
  const all = Array.from(document.querySelectorAll('body *')).slice(0, 4000)
  for (const el of all) {
    const pos = getComputedStyle(el).position
    if (pos !== 'fixed' && pos !== 'sticky') continue
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || ''
    if (banner.test([el.id, cls, el.getAttribute('aria-label') || ''].join(' '))) el.style.setProperty('display', 'none', 'important')
  }
  const style = document.createElement('style')
  style.textContent = 'html, body { scroll-behavior: auto !important; }'
  document.head.appendChild(style)

  const cursor = document.createElement('div')
  cursor.setAttribute('aria-hidden', 'true')
  cursor.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;will-change:transform'
  cursor.innerHTML =
    '<div data-ring style="position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;border:3px solid #219EBC;background:rgba(33,158,188,0.18);opacity:0;transform:scale(0.4)"></div>' +
    '<svg width="28" height="34" viewBox="0 0 28 34" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 2px 3px rgba(2,48,71,0.35))">' +
    '<path d="M3 2 L3 27 L9.5 21 L14 31 L18.5 29 L14 19.5 L23 19.5 Z" fill="#023047" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/></svg>'
  document.documentElement.appendChild(cursor)
  const ring = cursor.querySelector('[data-ring]')
  window.__wrennDemo = (scrollY, x, y, press) => {
    window.scrollTo(0, scrollY)
    cursor.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (1 - press * 0.12) + ')'
    ring.style.opacity = String(press)
    ring.style.transform = 'scale(' + (0.4 + press * 0.8) + ')'
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))
  }

  window.scrollTo(0, 0)
  const height = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)
  const targets = Array.from(document.querySelectorAll('a[href], button, [role="button"], input[type="submit"]'))
    .slice(0, 300)
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width >= 24 && r.height >= 16 && r.width <= 600 && r.height <= 200)
    .slice(0, 60)
    .map((r) => ({ x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }))
  return { height, targets }
})()`

function cleanPrepared(raw: unknown): { height: number; targets: DemoTarget[] } {
  const r = (raw ?? {}) as { height?: unknown; targets?: unknown }
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  const targets = (Array.isArray(r.targets) ? r.targets : []).slice(0, 60).map((t) => {
    const o = (t ?? {}) as Record<string, unknown>
    return { x: num(o.x), y: num(o.y), width: num(o.width), height: num(o.height) }
  })
  return { height: num(r.height) || DEMO_SIZE.height, targets }
}

// ffmpeg reads JPEG pictures from its input, one after another, and makes an H.264 MP4
function startFfmpeg(outFile: string) {
  const args = [
    '-y',
    '-f', 'image2pipe',
    '-c:v', 'mjpeg',
    '-framerate', String(DEMO_FPS),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-vf', `scale=${DEMO_SIZE.width}:${DEMO_SIZE.height}:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    '-r', String(DEMO_FPS),
    '-movflags', '+faststart',
    outFile
  ]
  const ffmpeg = spawn(getFfmpegPath(), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
  let log = ''
  ffmpeg.stderr.on('data', (chunk) => (log = (log + chunk.toString()).slice(-4000)))
  const done = new Promise<void>((resolve, reject) => {
    ffmpeg.on('error', reject)
    ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}\n${log}`))))
  })
  ffmpeg.stdin.on('error', () => {})
  done.catch(() => {})
  return { stdin: ffmpeg.stdin, done, process: ffmpeg }
}

async function recordFrames(wc: WebContents, outFile: string, stop: AbortSignal): Promise<void> {
  const prepared = cleanPrepared(await wc.executeJavaScript(PREPARE, true))
  const path = demoPath(prepared.height, prepared.targets)
  const total = Math.round(path.duration * DEMO_FPS)
  const ffmpeg = startFfmpeg(outFile)
  try {
    for (let i = 0; i < total; i++) {
      stop.throwIfAborted()
      const f = path.at(i / DEMO_FPS)
      await wc.executeJavaScript(`window.__wrennDemo(${f.scrollY.toFixed(1)}, ${f.cursorX.toFixed(1)}, ${f.cursorY.toFixed(1)}, ${f.press.toFixed(3)})`, true)
      const shot = await cdp<{ data: string }>(wc, 'Page.captureScreenshot', { format: 'jpeg', quality: 88 })
      if (!ffmpeg.stdin.write(Buffer.from(shot.data, 'base64'))) {
        await Promise.race([once(ffmpeg.stdin, 'drain'), ffmpeg.done])
      }
    }
    ffmpeg.stdin.end()
    await ffmpeg.done
  } catch (error) {
    ffmpeg.stdin.destroy()
    ffmpeg.process.kill('SIGKILL')
    await ffmpeg.done.catch(() => {})
    await rm(outFile, { force: true }).catch(() => {})
    throw error
  }
}

const runDemo: GrabRun<GrabbedFile> = async (url, dir, _ses, wc, stop) => {
  await mkdir(dir, { recursive: true })
  // The debugger's emulation commands wait forever on a window that has no page yet
  await wc.loadURL('about:blank')
  wc.debugger.attach('1.3')
  await cdp(wc, 'Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  await cdp(wc, 'Emulation.setDeviceMetricsOverride', { width: DEMO_SIZE.width, height: DEMO_SIZE.height, deviceScaleFactor: 1, mobile: false })
  await openPage(wc, url.href)
  await sleep(SETTLE_MS)
  stop.throwIfAborted()

  const name = `${namePart(url.hostname.replace(/^www\./, ''))}-demo.mp4`
  const path = join(dir, name)
  await recordFrames(wc, path, stop)
  const data = await readFile(path)
  return { path, name, type: 'video/mp4', data: new Uint8Array(data) }
}

// Records a demo of a public website. Takes about a minute. Throws a plain message.
export function recordSiteDemo(input: unknown): Promise<GrabbedFile> {
  return withGrabWindow(input, runDemo, DEMO_TIMEOUT_MS)
}
