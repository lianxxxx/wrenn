// "Make a video from a link": the user pastes their website's address, and Wrenn
// opens it in a hidden window, takes screenshots and picks up the logo, colors and fonts.
//
// 1. Check the address: only http(s), and only public sites (not this computer or the home network).
// 2. Open it in a hidden, locked-down window: no Node, no preload, no popups, no downloads,
//    no permission prompts, its own in-memory session (wiped before and after each grab).
// 3. Force light mode, then screenshot each screen-height section at desktop and phone width.
// 4. Read the logo, fonts and colors from the page, and download the logo and same-site fonts.
// 5. Save it all in userData/grabs/<id>/. The screen shows the files like normal uploads,
//    and startJob copies them into the job folder like any other file.

import { app, BrowserWindow, session, type Session, type WebContents } from 'electron'
import { randomBytes } from 'crypto'
import { lookup } from 'dns/promises'
import { isIP } from 'net'
import { mkdir, readdir, rm, stat, writeFile } from 'fs/promises'
import { join } from 'path'

import type { GrabbedFile, SiteGrab } from '../preload'
import { MAX_SITE_URL } from '../shared/limits'
import { bareHost, cleanSvg, isLocalName, isPrivateIp } from './siteSafety'

// The plain message for anything that goes wrong
const FAILED = "Couldn't open that page. Check the link, or upload screenshots instead."

// How long the page may take to load before we give up
const LOAD_TIMEOUT_MS = 30_000
// The whole grab (two page loads, screenshots, logo, fonts) never takes longer than this
const TOTAL_TIMEOUT_MS = 90_000
// After a timeout, how long to wait for the grab to stop before tidying up anyway
const GIVE_UP_MS = 15_000
// After loading, wait a moment for fonts, lazy pictures and intro animations
export const SETTLE_MS = 1500
// After each scroll, wait for lazy content and scroll animations
const SCROLL_WAIT_MS = 700
// Screenshots per size, top to bottom
const MAX_SHOTS = 6
const MAX_FONTS = 4
const MAX_LOGO_BYTES = 5 * 1024 * 1024
const MAX_FONT_BYTES = 3 * 1024 * 1024
// Grab folders older than this are deleted when Wrenn starts
const KEEP_GRABS_MS = 7 * 24 * 60 * 60 * 1000

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'phone', width: 390, height: 844, mobile: true }
] as const

const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

// Only one grab at a time
let busy = false

function grabsDir(): string {
  return join(app.getPath('userData'), 'grabs')
}

// Test-only: the Playwright test serves a page from this computer (127.0.0.1)
function allowLocal(): boolean {
  return process.env.WRENN_TEST_ALLOW_LOCAL_SITES === '1'
}

// ---------------------------------------------------------------------------
// Is this a public address?
// ---------------------------------------------------------------------------

// Turns what the user typed into a URL we're willing to open. "mysite.com" becomes "https://mysite.com".
function parseSiteUrl(input: unknown): URL | null {
  if (typeof input !== 'string') return null
  let text = input.trim()
  if (!text || text.length > MAX_SITE_URL) return null
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`
  try {
    const url = new URL(text)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname || url.username || url.password) return null
    return url
  } catch {
    return null
  }
}

// Name lookups for the grab that's running, so each name is only looked up once.
// Emptied at the start and end of every grab.
const lookups = new Map<string, Promise<boolean>>()

// Does this name or address lead to a public site? Looks the name up, so "localhost" and
// names that lead to the home network are turned down too.
// Known gap (accepted for now, low risk): Chromium looks the name up again on its own, so a
// hostile name that answers public first and private second could slip through
// ("DNS rebinding"). It needs a deliberately malicious link, and Electron has no way to pin the
// address Chromium uses (checked in Electron 45).
function isPublicHost(hostname: string): Promise<boolean> {
  const host = bareHost(hostname)
  if (isLocalName(host)) return Promise.resolve(false)
  if (isIP(host)) return Promise.resolve(!isPrivateIp(host))
  let found = lookups.get(host)
  if (!found) {
    found = lookup(host, { all: true }).then(
      (list) => list.length > 0 && list.every((a) => !isPrivateIp(a.address)),
      () => false
    )
    lookups.set(host, found)
  }
  return found
}

async function isPublicUrl(url: URL): Promise<boolean> {
  if (allowLocal()) return true
  return isPublicHost(url.hostname)
}

// ---------------------------------------------------------------------------
// The hidden window
// ---------------------------------------------------------------------------

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// One in-memory session for every grab: nothing can be downloaded or allowed, and what
// the last site left behind (cookies, storage, cache) is wiped before and after each grab.
let grabSes: Session | undefined

function grabSession(): Session {
  if (grabSes) return grabSes
  const ses = session.fromPartition('wrenn-grab', { cache: false })
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (event) => event.preventDefault())
  // The page can't reach this computer or the home network either (except in the test).
  // Names are looked up first, so a name that leads to 192.168.x.x is stopped too.
  // This also covers ses.fetch, which download() uses for the logo and fonts.
  if (!allowLocal()) {
    ses.webRequest.onBeforeRequest((details, callback) => {
      let u: URL
      try {
        u = new URL(details.url)
      } catch {
        callback({ cancel: true })
        return
      }
      if (u.protocol === 'data:' || u.protocol === 'blob:') {
        callback({ cancel: false })
        return
      }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        callback({ cancel: true })
        return
      }
      isPublicHost(u.hostname).then(
        (ok) => callback({ cancel: !ok }),
        () => callback({ cancel: true })
      )
    })
  }
  grabSes = ses
  return ses
}

// Wipes what the last site left in the grab session
async function wipeSession(ses: Session): Promise<void> {
  await ses.clearStorageData().catch(() => {})
  await ses.clearCache().catch(() => {})
}

function makeHiddenWindow(ses: Session): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      session: ses,
      // Locked down: a stranger's page runs in here
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // Drawn in memory, never on screen. Screenshots of a plain hidden window never arrive.
      offscreen: true,
      backgroundThrottling: false,
      javascript: true,
      spellcheck: false
    }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.setAudioMuted(true)
  // WebRTC doesn't go through the address check above, so it gets no direct connections
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  return win
}

// Chrome DevTools commands (emulation and screenshots), sent through Electron's debugger
export async function cdp<T = unknown>(wc: WebContents, method: string, params: Record<string, unknown> = {}): Promise<T> {
  return (await wc.debugger.sendCommand(method, params)) as T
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
    const result = await Promise.race([loaded, wait(LOAD_TIMEOUT_MS).then(() => 'timeout' as const)])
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
    await wait(100)
  }
  return check()
}

// Screenshots of each screen-height section, from the top down
async function takeShots(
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
  await wait(SETTLE_MS)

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
    await wait(SCROLL_WAIT_MS)
    const shot = await cdp<{ data: string }>(wc, 'Page.captureScreenshot', { format: 'jpeg', quality: 90 })
    const name = `${host}-${viewport.name}-${i + 1}.jpg`
    const path = join(dir, name)
    const data = Buffer.from(shot.data, 'base64')
    await writeFile(path, data)
    files.push({ path, name, type: 'image/jpeg', data: new Uint8Array(data) })
  }
  return files
}

// ---------------------------------------------------------------------------
// Logo, fonts and colors
// ---------------------------------------------------------------------------

type PageBrand = {
  logo: { kind: 'url'; url: string } | { kind: 'svg'; svg: string } | null
  colors: string[]
  fonts: string[]
  fontFiles: { url: string; family: string; weight: string }[]
}

// Runs inside the page. Plain JavaScript in a string, so nothing from Node goes in there.
const READ_BRAND = `(() => {
  const out = { logo: null, colors: [], fonts: [], fontFiles: [] }
  const hex = (c) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(c || '')
    if (!m) return ''
    const p = m[1].split(/[\\s,/]+/).filter(Boolean).map(Number)
    if (p.length < 3 || (p.length > 3 && p[3] < 0.5)) return ''
    return '#' + p.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()
  }
  const style = (el) => (el ? getComputedStyle(el) : null)
  const addColor = (c) => { const h = hex(c); if (h && !out.colors.includes(h)) out.colors.push(h) }
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 }

  // Colors: page background, text, header, headings, buttons and links
  const body = document.body
  addColor(style(body)?.backgroundColor)
  addColor(style(document.documentElement)?.backgroundColor)
  addColor(style(body)?.color)
  const header = document.querySelector('header, [role="banner"], nav')
  addColor(style(header)?.backgroundColor)
  const h1 = document.querySelector('h1') || document.querySelector('h2')
  addColor(style(h1)?.color)
  const buttons = Array.from(document.querySelectorAll('button, a[class*="btn"], a[class*="button"], [role="button"], input[type="submit"]')).filter(visible).slice(0, 8)
  for (const b of buttons) { addColor(style(b).backgroundColor); addColor(style(b).color) }
  const link = Array.from(document.querySelectorAll('main a, a')).find(visible)
  addColor(style(link)?.color)
  out.colors = out.colors.slice(0, 8)

  // Fonts: the headline's and the body text's, by name
  const generic = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', '-apple-system', 'blinkmacsystemfont', 'inherit', 'initial']
  for (const el of [h1, body]) {
    const first = (style(el)?.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '')
    if (first && !generic.includes(first.toLowerCase()) && !out.fonts.includes(first)) out.fonts.push(first)
  }
  // Font files from @font-face, only from this site, only for the fonts above
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules
      try { rules = sheet.cssRules } catch { continue }
      for (const rule of Array.from(rules || [])) {
        if (!(rule instanceof CSSFontFaceRule)) continue
        const family = rule.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, '')
        if (!out.fonts.includes(family)) continue
        const src = rule.style.getPropertyValue('src')
        const m = /url\\(\\s*["']?([^"')]+)["']?\\s*\\)/.exec(src)
        if (!m) continue
        const url = new URL(m[1], sheet.href || location.href)
        if (url.origin !== location.origin) continue
        out.fontFiles.push({ url: url.href, family, weight: rule.style.getPropertyValue('font-weight').trim() || '400' })
      }
    }
  } catch {}

  // Logo: a picture in the header, or anything called "logo"
  const isLogo = (el) => /logo/i.test([el.id, el.getAttribute('class'), el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('src')].join(' '))
  const inHeader = header ? Array.from(header.querySelectorAll('img, svg')) : []
  const all = Array.from(document.querySelectorAll('img, svg'))
  const logoEl =
    inHeader.find((el) => visible(el) && (isLogo(el) || isLogo(el.parentElement || el))) ||
    all.find((el) => visible(el) && isLogo(el)) ||
    inHeader.find((el) => visible(el) && el.closest('a[href="/"], a[href="' + location.origin + '/"]'))
  if (logoEl && logoEl.tagName.toLowerCase() === 'img' && (logoEl.currentSrc || logoEl.src)) {
    out.logo = { kind: 'url', url: logoEl.currentSrc || logoEl.src }
  } else if (logoEl) {
    const svg = logoEl.cloneNode(true)
    if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    out.logo = { kind: 'svg', svg: svg.outerHTML }
  } else {
    const touch = document.querySelector('link[rel~="apple-touch-icon"]')
    const og = document.querySelector('meta[property="og:image"]')
    if (touch && touch.href) out.logo = { kind: 'url', url: touch.href }
    else if (og && og.content) out.logo = { kind: 'url', url: new URL(og.content, location.href).href }
  }
  return out
})()`

// Picture types Wrenn can use as a logo, by content type and by file ending
const LOGO_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg'
}
const FONT_TYPES = ['.woff2', '.woff', '.ttf', '.otf']

// The answer's bytes, or null as soon as it's bigger than maxBytes (a site could send gigabytes)
async function readUpTo(response: Response, maxBytes: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length
    if (size > maxBytes) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// Downloads a file through the grab's own session. Only public http(s) addresses.
async function download(ses: Session, address: string, maxBytes: number, stop: AbortSignal): Promise<{ data: Buffer; type: string } | null> {
  try {
    if (address.startsWith('data:')) {
      const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(address)
      if (!m) return null
      const data = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8')
      return data.length <= maxBytes ? { data, type: m[1].toLowerCase() } : null
    }
    const url = parseSiteUrl(address)
    if (!url || !(await isPublicUrl(url))) return null
    // Redirects are safe to follow: the session's onBeforeRequest filter sees every hop of
    // ses.fetch and cancels one that leads to the home network (checked by hand, 2026-11-30).
    // redirect: 'manual' is no use here, Electron just fails with "Redirect was cancelled".
    const signal = AbortSignal.any([stop, AbortSignal.timeout(10_000)])
    const response = await ses.fetch(url.href, { signal })
    if (!response.ok) return null
    const data = await readUpTo(response, maxBytes)
    if (!data?.length) return null
    return { data, type: (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() }
  } catch {
    return null
  }
}

// What kind of picture is this logo? Content type first, then the address's file ending.
function logoExt(type: string, address: string): string | null {
  if (LOGO_TYPES[type]) return LOGO_TYPES[type]
  const m = /\.(png|jpe?g|webp|gif|svg)(?:[?#]|$)/i.exec(address)
  return m ? (m[1].toLowerCase() === 'jpeg' ? '.jpg' : `.${m[1].toLowerCase()}`) : null
}

// A safe file name part, like "Inter" or "Open-Sans"
export function namePart(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'font'
}

async function saveLogo(ses: Session, brand: PageBrand, dir: string, stop: AbortSignal): Promise<GrabbedFile | undefined> {
  if (!brand.logo) return undefined
  let data: Buffer
  let ext: string | null
  if (brand.logo.kind === 'svg') {
    // Copied from a stranger's page: take out anything that could run
    const svg = cleanSvg(brand.logo.svg)
    if (!svg) return undefined
    data = Buffer.from(svg, 'utf8')
    ext = '.svg'
  } else {
    const got = await download(ses, brand.logo.url, MAX_LOGO_BYTES, stop)
    if (!got) return undefined
    data = got.data
    ext = logoExt(got.type, brand.logo.url)
  }
  if (!ext) return undefined
  const name = `logo${ext}`
  const path = join(dir, name)
  await writeFile(path, data)
  const type = Object.keys(LOGO_TYPES).find((t) => LOGO_TYPES[t] === ext) ?? 'image/png'
  return { path, name, type, data: new Uint8Array(data) }
}

async function saveFonts(ses: Session, brand: PageBrand, dir: string, stop: AbortSignal): Promise<GrabbedFile[]> {
  const files: GrabbedFile[] = []
  const taken = new Set<string>()
  for (const font of brand.fontFiles) {
    if (files.length >= MAX_FONTS) break
    const m = /\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(font.url)
    if (!m) continue
    const ext = `.${m[1].toLowerCase()}`
    if (!FONT_TYPES.includes(ext)) continue
    // Named after the font, so Claude Code can tell which file is which
    const name = `${namePart(font.family)}-${namePart(font.weight)}${ext}`
    if (taken.has(name.toLowerCase())) continue
    const got = await download(ses, font.url, MAX_FONT_BYTES, stop)
    if (!got) continue
    taken.add(name.toLowerCase())
    const path = join(dir, name)
    await writeFile(path, got.data)
    files.push({ path, name, type: 'font/' + ext.slice(1), data: new Uint8Array(got.data) })
  }
  return files
}

// Keeps only real hex colors and plain font names, whatever the page sent back
function cleanBrand(raw: unknown): PageBrand {
  const r = (raw ?? {}) as Record<string, unknown>
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const colors = list(r.colors).filter((c): c is string => typeof c === 'string' && /^#[0-9A-F]{6}$/.test(c)).slice(0, 8)
  const fonts = list(r.fonts)
    .filter((f): f is string => typeof f === 'string')
    .map((f) => f.replace(/[^\w .-]/g, '').trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 3)
  const fontFiles = list(r.fontFiles)
    .filter((f): f is PageBrand['fontFiles'][number] => {
      const o = f as Record<string, unknown>
      return !!o && typeof o.url === 'string' && typeof o.family === 'string' && typeof o.weight === 'string'
    })
    .slice(0, 20)
  let logo: PageBrand['logo'] = null
  const l = r.logo as Record<string, unknown> | null
  if (l && l.kind === 'url' && typeof l.url === 'string') logo = { kind: 'url', url: l.url }
  if (l && l.kind === 'svg' && typeof l.svg === 'string' && /^<svg[\s>]/i.test(l.svg)) logo = { kind: 'svg', svg: l.svg }
  return { logo, colors, fonts, fontFiles }
}

// ---------------------------------------------------------------------------
// What index.ts calls
// ---------------------------------------------------------------------------

// The steps, in the hidden window. grabSite below sets it up and tidies up after.
async function runGrab(url: URL, dir: string, ses: Session, wc: WebContents, stop: AbortSignal): Promise<SiteGrab> {
  await mkdir(dir, { recursive: true })
  // The debugger's emulation commands wait forever on a window that has no page yet
  await wc.loadURL('about:blank')
  wc.debugger.attach('1.3')
  // Light mode: most screenshots look best that way, and it matches what most people see first
  await cdp(wc, 'Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  const host = namePart(url.hostname.replace(/^www\./, ''))

  // Desktop first, and read the brand there (the full header and logo show at desktop width)
  const desktop = await takeShots(wc, url.href, VIEWPORTS[0], dir, host)
  await wc.executeJavaScript('window.scrollTo(0, 0)', true)
  const brand = cleanBrand(await wc.executeJavaScript(READ_BRAND, true).catch(() => null))
  const logo = await saveLogo(ses, brand, dir, stop).catch(() => undefined)
  const fonts = await saveFonts(ses, brand, dir, stop).catch(() => [])
  // Timed out already? Don't start the phone shots
  stop.throwIfAborted()

  // Phone: a missing phone view isn't worth failing the whole grab for
  const phone = await takeShots(wc, url.href, VIEWPORTS[1], dir, host).catch(() => [])

  return {
    url: url.href,
    photos: [...desktop, ...phone],
    logo,
    fonts,
    colors: brand.colors,
    fontFamilies: brand.fonts
  }
}

export function grabSite(input: unknown): Promise<SiteGrab> {
  return withGrabWindow(input, runGrab, TOTAL_TIMEOUT_MS)
}

// What runs in the hidden window: the grab above, or "Record a demo" (siteDemo.ts).
// dir is a new, empty folder in userData/grabs/ for its files.
export type GrabRun<T> = (url: URL, dir: string, ses: Session, wc: WebContents, stop: AbortSignal) => Promise<T>

// Checks the address (public sites only), then runs one job in the locked-down hidden window,
// one at a time. Any failure becomes the same plain message. Always tidies up after.
export async function withGrabWindow<T>(input: unknown, run: GrabRun<T>, totalMs: number): Promise<T> {
  if (busy) throw new Error('Wrenn is already looking at a site. Give it a moment.')
  // Set before anything waits, so two quick clicks can't both start a grab
  busy = true
  try {
    const url = parseSiteUrl(input)
    if (!url) throw new Error('That link doesn\'t look right. Try one like https://yoursite.com.')
    lookups.clear()
    if (!(await isPublicUrl(url))) throw new Error('Wrenn can only open public websites, not pages on this computer or your home network.')
    return await runInWindow(url, run, totalMs)
  } finally {
    busy = false
    lookups.clear()
  }
}

// Opens the hidden window, runs the job, and always tidies up after
async function runInWindow<T>(url: URL, run: GrabRun<T>, totalMs: number): Promise<T> {
  const id = `${Date.now()}-${randomBytes(3).toString('hex')}`
  const dir = join(grabsDir(), id)
  const ses = grabSession()
  await wipeSession(ses)
  const win = makeHiddenWindow(ses)
  const wc = win.webContents
  // On a timeout, stop tells the downloads to give up, so the grab really ends
  const stop = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const grab = run(url, dir, ses, wc, stop.signal)
  try {
    const tooLong = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        stop.abort()
        reject(new Error('The whole grab took too long.'))
      }, totalMs)
    })
    return await Promise.race([grab, tooLong])
  } catch (error) {
    console.error('Grabbing the site failed:', error)
    throw new Error(FAILED)
  } finally {
    clearTimeout(timer)
    try {
      if (wc.debugger.isAttached()) wc.debugger.detach()
    } catch {
      // Already gone
    }
    if (!win.isDestroyed()) win.destroy()
    // Wait for the grab to really end before tidying up, so a timed-out grab can't
    // keep writing files or use the session while the next grab starts. But not forever:
    // a frozen page can leave a call to the destroyed window hanging, and then Wrenn
    // would say "Grabbing..." until it restarts.
    const finished = await Promise.race([
      grab.then(
        () => true,
        () => false
      ),
      wait(GIVE_UP_MS).then(() => false)
    ])
    if (!finished || stop.signal.aborted) await rm(dir, { recursive: true, force: true }).catch(() => {})
    await wipeSession(ses)
  }
}

// Deletes grab folders older than a week. Errors are ignored (try again next time).
export async function cleanOldGrabs(): Promise<void> {
  const names = await readdir(grabsDir()).catch(() => [] as string[])
  for (const name of names) {
    const folder = join(grabsDir(), name)
    try {
      const info = await stat(folder)
      if (Date.now() - info.mtimeMs > KEEP_GRABS_MS) await rm(folder, { recursive: true, force: true })
    } catch {
      // This folder is in use: try it again next time, and go on with the others
    }
  }
}
