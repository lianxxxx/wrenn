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
//
// Each step has its own file in this folder. This one runs the steps and cleans up old grabs.

import type { Session, WebContents } from 'electron'
import { mkdir, readdir, rm, stat } from 'fs/promises'
import { join } from 'path'

import type { SiteGrab } from '../../preload'

import { cleanBrand, READ_BRAND } from './brand'
import { namePart, saveFonts, saveLogo } from './files'
import { cdp, takeShots, VIEWPORTS } from './page'
import { grabsDir, withGrabWindow } from './window'

// The whole grab (two page loads, screenshots, logo, fonts) never takes longer than this
const TOTAL_TIMEOUT_MS = 90_000

// Grab folders older than this are deleted when Wrenn starts
const KEEP_GRABS_MS = 7 * 24 * 60 * 60 * 1000

// The steps, in the hidden window. withGrabWindow (window.ts) sets it up and tidies up after.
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
