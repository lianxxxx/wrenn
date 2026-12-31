// Is this a public address? Wrenn only opens public websites, never this computer or the home network.

import { lookup } from 'dns/promises'
import { isIP } from 'net'

import { MAX_SITE_URL } from '../../shared/limits'
import { bareHost, isLocalName, isPrivateIp } from '../siteSafety'

// Test-only: the Playwright test serves a page from this computer (127.0.0.1)
export function allowLocal(): boolean {
  return process.env.WRENN_TEST_ALLOW_LOCAL_SITES === '1'
}

// Turns what the user typed into a URL we're willing to open. "mysite.com" becomes "https://mysite.com".
export function parseSiteUrl(input: unknown): URL | null {
  if (typeof input !== 'string') return null
  let text = input.trim()
  if (!text || text.length > MAX_SITE_URL) return null
  // "mysite.com:8080" is a site with a port, not a link that starts with "mysite.com:"
  const hasPort = /^[^/:]+\.[^/:]+:\d+(?:[/?#]|$)/.test(text)
  if (hasPort || !/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`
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

export function forgetLookups(): void {
  lookups.clear()
}

// Does this name or address lead to a public site? Looks the name up, so "localhost" and
// names that lead to the home network are turned down too.
// Known gap (accepted for now, low risk): Chromium looks the name up again on its own, so a
// hostile name that answers public first and private second could slip through
// ("DNS rebinding"). It needs a deliberately malicious link, and Electron has no way to pin the
// address Chromium uses (checked in Electron 45).
export function isPublicHost(hostname: string): Promise<boolean> {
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

export async function isPublicUrl(url: URL): Promise<boolean> {
  if (allowLocal()) return true
  return isPublicHost(url.hostname)
}
