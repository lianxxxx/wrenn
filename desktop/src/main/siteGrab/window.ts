// The hidden, locked-down window a stranger's site opens in, and its own session.
// Runs one job at a time in it, with a time limit, and always tidies up after.

import { app, BrowserWindow, session, type Session, type WebContents } from 'electron'
import { randomBytes } from 'crypto'
import { rm } from 'fs/promises'
import { join } from 'path'

import { sleep } from '../sleep'

import { allowLocal, forgetLookups, isPublicHost, isPublicUrl, parseSiteUrl } from './address'

// The plain message for anything that goes wrong
const FAILED = "Couldn't open that page. Check the link, or upload screenshots instead."

// After a timeout, how long to wait for the grab to stop before tidying up anyway
const GIVE_UP_MS = 15_000

// Only one grab at a time
let busy = false

export function grabsDir(): string {
  return join(app.getPath('userData'), 'grabs')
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
  // This also covers ses.fetch, which download() (files.ts) uses for the logo and fonts.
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

// What runs in the hidden window: the grab (index.ts), or "Record a demo" (siteDemo.ts).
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
    forgetLookups()
    if (!(await isPublicUrl(url))) throw new Error('Wrenn can only open public websites, not pages on this computer or your home network.')
    return await runInWindow(url, run, totalMs)
  } finally {
    busy = false
    forgetLookups()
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
      sleep(GIVE_UP_MS).then(() => false)
    ])
    if (!finished || stop.signal.aborted) await rm(dir, { recursive: true, force: true }).catch(() => {})
    await wipeSession(ses)
  }
}
