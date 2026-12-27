// Downloading the logo and the site's own fonts, and saving them in the grab folder.

import type { Session } from 'electron'
import { writeFile } from 'fs/promises'
import { join } from 'path'

import type { GrabbedFile } from '../../preload'
import { cleanSvg } from '../siteSafety'

import { isPublicUrl, parseSiteUrl } from './address'
import type { PageBrand } from './brand'

const MAX_FONTS = 4
const MAX_LOGO_BYTES = 5 * 1024 * 1024
const MAX_FONT_BYTES = 3 * 1024 * 1024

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

// The site's name for its files: "www.my-site.com" becomes "my-site-com"
export function siteName(url: URL): string {
  return namePart(url.hostname.replace(/^www\./, ''))
}

// A safe file name part, like "Inter" or "Open-Sans"
function namePart(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'font'
}

export async function saveLogo(ses: Session, brand: PageBrand, dir: string, stop: AbortSignal): Promise<GrabbedFile | undefined> {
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

export async function saveFonts(ses: Session, brand: PageBrand, dir: string, stop: AbortSignal): Promise<GrabbedFile[]> {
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
