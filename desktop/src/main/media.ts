// The wrenn-media:// address, so the screens can play finished videos.
//
// The page can't open files from disk directly (that would be unsafe), so it asks for
// wrenn-media://video/<file name> and we answer with that file from Videos\Wrenn.
// Only .mp4 files sitting directly in that folder are served, plus the songs and sound effects
// that ship with Wrenn (wrenn-media://sound/..., for the editor), and the files of the editor's
// saved edit (wrenn-media://file/<full path>, see editDraft.ts). Nothing else on the disk.
//
// Video players ask for pieces of the file ("Range" requests) when you jump around,
// so we answer those with just that piece (status 206). That's what makes seeking work.

import { protocol } from 'electron'
import { createReadStream } from 'fs'
import { stat } from 'fs/promises'
import { dirname, extname, resolve } from 'path'
import { Readable } from 'stream'

import { soundsDir } from './audio/sounds'
import { isDraftFile } from './editDraft'
import { outputDir } from './library'

const SCHEME = 'wrenn-media'

// Must run BEFORE the app is ready (Electron's rule for custom schemes)
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }
  ])
}

// Turn "wrenn-media://video/<name>" into a full path inside Videos\Wrenn, or null if it's not allowed
function videoFromName(name: string): string | null {
  // Just a plain file name: no folders, no "..", only .mp4
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return null
  if (!name.toLowerCase().endsWith('.mp4')) return null

  // Double check: the file's folder must be exactly Videos\Wrenn
  const folder = resolve(outputDir())
  const file = resolve(folder, name)
  if (dirname(file).toLowerCase() !== folder.toLowerCase()) return null
  return file
}

// Content types for the sounds the editor plays
const AUDIO_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac'
}

// Content types for the saved edit's files (videos, voice clips, songs)
const DRAFT_TYPES: Record<string, string> = {
  ...AUDIO_TYPES,
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm'
}

// "wrenn-media://sound/music/<vibe>/<name>" or "wrenn-media://sound/sfx/<name>": one of the sounds
// that ship with Wrenn (the editor plays them). Nothing else in the sounds folder is served.
function soundFromPath(parts: string[]): string | null {
  if (parts.some((p) => !p || p.includes('\\') || p.includes('..'))) return null
  const ok = (parts.length === 3 && parts[0] === 'music' && /^[a-z]+$/.test(parts[1])) || (parts.length === 2 && parts[0] === 'sfx')
  if (!ok || !AUDIO_TYPES[extname(parts[parts.length - 1]).toLowerCase()]) return null
  const base = resolve(soundsDir(), parts[0])
  const file = resolve(base, ...parts.slice(1))
  const expected = parts.length === 3 ? resolve(base, parts[1]) : base
  if (dirname(file).toLowerCase() !== expected.toLowerCase()) return null
  return file
}

// The file and its content type for an address, or null if it's not allowed
function fileFromUrl(url: string): { file: string; type: string } | null {
  try {
    const parsed = new URL(url)
    const parts = parsed.pathname.slice(1).split('/').map(decodeURIComponent)
    if (parsed.host === 'video' && parts.length === 1) {
      const file = videoFromName(parts[0])
      return file ? { file, type: 'video/mp4' } : null
    }
    if (parsed.host === 'file' && parts.length === 1) {
      const type = DRAFT_TYPES[extname(parts[0]).toLowerCase()]
      return type && isDraftFile(parts[0]) ? { file: parts[0], type } : null
    }
    if (parsed.host === 'sound') {
      const file = soundFromPath(parts)
      return file ? { file, type: AUDIO_TYPES[extname(file).toLowerCase()] } : null
    }
  } catch {
    return null
  }
  return null
}

// Reads "bytes=100-199", "bytes=100-" or "bytes=-500" into start and end (end included).
// Returns null if the range can't be served.
function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || (match[1] === '' && match[2] === '')) return null

  let start: number
  let end: number
  if (match[1] === '') {
    // "bytes=-500" means the last 500 bytes
    start = Math.max(0, size - Number(match[2]))
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1)
  }
  if (start > end || start >= size) return null
  return { start, end }
}

// The file's bytes from start to end, as something a Response can send
function streamFile(file: string, start: number, end: number): ReadableStream {
  return Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream
}

// Must run AFTER the app is ready
export function registerMediaHandler(): void {
  protocol.handle(SCHEME, async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })

    const found = fileFromUrl(request.url)
    if (!found) return new Response(null, { status: 404 })
    const { file, type } = found

    const info = await stat(file).catch(() => null)
    if (!info || !info.isFile()) return new Response(null, { status: 404 })

    const size = info.size
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes' }
    const range = request.headers.get('range')

    // No range asked: send the whole file
    if (!range) {
      const body = request.method === 'HEAD' || size === 0 ? null : streamFile(file, 0, size - 1)
      return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(size) } })
    }

    const part = parseRange(range, size)
    if (!part) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
    }

    const body = request.method === 'HEAD' ? null : streamFile(file, part.start, part.end)
    return new Response(body, {
      status: 206,
      headers: {
        ...headers,
        'Content-Length': String(part.end - part.start + 1),
        'Content-Range': `bytes ${part.start}-${part.end}/${size}`
      }
    })
  })
}
