// Opening the page in the hidden window, and taking screenshots of it.

import type { WebContents } from 'electron'
import { writeFile } from 'fs/promises'
import { join } from 'path'

import type { GrabbedFile } from '../../preload'
import { sleep } from '../sleep'

// How long the page may take to load before we give up
const LOAD_TIMEOUT_MS = 30_000

// After loading, wait a moment for fonts, lazy pictures and intro animations
export const SETTLE_MS = 1500
// After each scroll, wait for lazy content and scroll animations
const SCROLL_WAIT_MS = 700
// Screenshots per size, top to bottom
const MAX_SHOTS = 6

export const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'phone', width: 390, height: 844, mobile: true }
] as const

const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

// Chrome DevTools commands (emulation and screenshots), sent through Electron's debugger
export async function cdp<T = unknown>(wc: WebContents, method: string, params: Record<string, unknown> = {}): Promise<T> {
  return (await wc.debugger.sendCommand(method, params)) as T
}

// The first steps in a new hidden window, before any address
export async function preparePage(wc: WebContents): Promise<void> {
  // The debugger's emulation commands wait forever on a window that has no page yet
  await wc.loadURL('about:blank')
  wc.debugger.attach('1.3')
  // Light mode: most screenshots look best that way, and it matches what most people see first
  await cdp(wc, 'Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
}

// Opens the address. Waits for the page, or at least its HTML, for up to 30 seconds.
export async function openPage(wc: WebContents, url: string): Promise<void> {
  let domReady = false
  // A real failure (no such site, connection refused), not the "aborted" some redirects give
  let failed = false
  // The page's HTTP status, like 200 or 404
  let status = 0
  const onDom = (): void => {
    domReady = true
  }
  const onFail = (_e: unknown, code: number, _desc: string, _url: string, isMainFrame: boolean): void => {
    if (isMainFrame && code !== -3) failed = true
  }
  const onNavigate = (_e: unknown, _url: string, code: number): void => {
    status = code
  }
  wc.on('dom-ready', onDom)
  wc.on('did-fail-load', onFail)
  wc.on('did-navigate', onNavigate)
  try {
    const loaded = wc.loadURL(url).then(
      () => true,
      // Some sites "abort" the first load on a redirect but still show the page
      () => false
    )
    const result = await Promise.race([loaded, sleep(LOAD_TIMEOUT_MS).then(() => 'timeout' as const)])
    // Chromium shows its own error page when a site can't be reached: never screenshot that
    const ok = (): boolean => !failed && status < 400
    if (result === true && ok()) return
    // Not fully loaded, but the HTML is there: good enough for screenshots
    if (result !== true && ok() && (domReady || (await waitFor(() => domReady, 3000))) && ok()) return
    throw new Error(result === 'timeout' ? 'The page took too long.' : `The page did not load (status ${status}).`)
  } finally {
    wc.removeListener('dom-ready', onDom)
    wc.removeListener('did-fail-load', onFail)
    wc.removeListener('did-navigate', onNavigate)
  }
}

async function waitFor(check: () => boolean, ms: number): Promise<boolean> {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if (check()) return true
    await sleep(100)
  }
  return check()
}

// Screenshots of each screen-height section, from the top down
export async function takeShots(
  wc: WebContents,
  url: string,
  viewport: (typeof VIEWPORTS)[number],
  dir: string,
  host: string
): Promise<GrabbedFile[]> {
  await cdp(wc, 'Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    mobile: viewport.mobile
  })
  await cdp(wc, 'Emulation.setTouchEmulationEnabled', { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 })
  if (viewport.mobile) wc.setUserAgent(PHONE_UA)
  await openPage(wc, url)
  await sleep(SETTLE_MS)

  const pageHeight = Number(
    await wc.executeJavaScript(
      'Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)',
      true
    )
  )
  const count = Math.max(1, Math.min(MAX_SHOTS, Math.ceil((pageHeight || viewport.height) / viewport.height)))

  const files: GrabbedFile[] = []
  for (let i = 0; i < count; i++) {
    await wc.executeJavaScript(`window.scrollTo(0, ${i * viewport.height})`, true)
    await sleep(SCROLL_WAIT_MS)
    const shot = await cdp<{ data: string }>(wc, 'Page.captureScreenshot', { format: 'jpeg', quality: 90 })
    const name = `${host}-${viewport.name}-${i + 1}.jpg`
    const path = join(dir, name)
    const data = Buffer.from(shot.data, 'base64')
    await writeFile(path, data)
    files.push({ path, name, type: 'image/jpeg', data: new Uint8Array(data) })
  }
  return files
}
