// The free AI's file tools: list, read and write files, only inside the job folder.
// Claude Code and Codex have their own sandbox for this. The free AI runs inside Wrenn, so these
// checks are its sandbox: no absolute paths, no "..", no links that point out of the folder,
// and writes only where the template allows them (scene/ and done.json).
// They throw FileToolError with a short message the model gets back as the tool's answer.

import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'fs'
import { dirname, extname, isAbsolute, join, posix, relative, resolve, sep, win32 } from 'path'

export class FileToolError extends Error {}

// Long enough for wrenn.js with room to grow. Bigger files are cut.
const MAX_READ_CHARS = 120_000
// A scene file bigger than this is a mistake
const MAX_WRITE_CHARS = 500_000
const MAX_LISTED = 300

// Files the model can't read as text (it gets the screenshots as pictures instead)
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico',
  '.mp4', '.webm', '.mov', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac',
  '.woff', '.woff2', '.ttf', '.otf', '.zip', '.pdf'
])

// Folders the model doesn't need to see (the look check's backup of the scene)
const SKIP_DIRS = new Set(['scene-first-version', 'node_modules'])

// "scene\\index.html" or "./scene/index.html" -> "scene/index.html". Throws for anything that
// could leave the job folder.
function cleanRelative(rel: unknown): string {
  if (typeof rel !== 'string' || !rel.trim()) throw new FileToolError('The path is empty.')
  if (rel.length > 300 || rel.includes('\0')) throw new FileToolError('That path is not allowed.')
  const slashed = rel.trim().replace(/\\/g, '/')
  if (isAbsolute(rel) || win32.isAbsolute(rel) || posix.isAbsolute(slashed) || /^[a-zA-Z]:/.test(slashed)) {
    throw new FileToolError('Use a path inside this folder, like scene/index.html, not a full path.')
  }
  const parts = slashed.split('/').filter((part) => part !== '' && part !== '.')
  if (parts.length === 0) throw new FileToolError('The path is empty.')
  if (parts.includes('..')) throw new FileToolError('Paths may not use "..". Stay inside this folder.')
  return parts.join('/')
}

// The full path for a path the model sent, checked to be inside the job folder.
// Every part that already exists is checked too: a link (or a Windows junction) anywhere on
// the way is turned down, so it can't lead out of the folder.
export function safeJobPath(dir: string, rel: unknown): string {
  const clean = cleanRelative(rel)
  const root = resolve(dir)
  const full = resolve(root, clean)
  if (!full.startsWith(root + sep)) throw new FileToolError('That path is outside this folder.')

  let current = root
  for (const part of clean.split('/')) {
    current = join(current, part)
    if (!existsSync(current)) break
    if (lstatSync(current).isSymbolicLink()) throw new FileToolError('That path goes through a link, which is not allowed.')
  }
  // Belt and braces: the real place of the deepest part that exists must be in the real folder
  let existing = full
  while (!existsSync(existing) && existing !== root) existing = dirname(existing)
  const realRoot = realpathSync(root)
  const realExisting = realpathSync(existing)
  if (realExisting !== realRoot && !realExisting.startsWith(realRoot + sep)) {
    throw new FileToolError('That path is outside this folder.')
  }
  return full
}

// Every file in the job folder (or one folder in it), one per line with its size
export function listJobFiles(dir: string, sub?: unknown): string {
  const start = sub === undefined || sub === '' || sub === '.' ? resolve(dir) : safeJobPath(dir, sub)
  if (!existsSync(start) || !statSync(start).isDirectory()) throw new FileToolError('That folder does not exist.')
  const lines: string[] = []
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (lines.length >= MAX_LISTED) return
      if (entry.isSymbolicLink()) continue
      const full = join(folder, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full)
      } else if (entry.isFile()) {
        const rel = relative(resolve(dir), full).split(sep).join('/')
        lines.push(`${rel} (${statSync(full).size} bytes)`)
      }
    }
  }
  walk(start)
  if (lines.length >= MAX_LISTED) lines.push(`(only the first ${MAX_LISTED} files are listed)`)
  return lines.join('\n') || '(no files)'
}

export function readJobFile(dir: string, rel: unknown): string {
  const full = safeJobPath(dir, rel)
  if (!existsSync(full) || !statSync(full).isFile()) throw new FileToolError('That file does not exist.')
  if (BINARY_EXTS.has(extname(full).toLowerCase())) {
    throw new FileToolError("That's a picture, video, sound or font file, so it can't be read as text. Use it by its path.")
  }
  const text = readFileSync(full, 'utf8')
  if (text.length <= MAX_READ_CHARS) return text
  return `${text.slice(0, MAX_READ_CHARS)}\n\n(The file is longer: only the first ${MAX_READ_CHARS} characters are shown.)`
}

// Where the template lets the AI write: scene/ (but not Wrenn's own helpers in it), caption.json and done.json.
// Windows and Mac ignore upper and lower case, and Windows drops dots and spaces at the end of a
// name, so "scene/Wrenn.js." is the same file as "scene/wrenn.js": compare that way.
function writeAllowed(path: string): boolean {
  const clean = path
    .split('/')
    .map((part) => part.toLowerCase().replace(/[. ]+$/, ''))
    .join('/')
  // done.json, and caption.json: the text to post with the video (see caption.ts)
  if (clean === 'done.json' || clean === 'caption.json') return true
  if (!clean.startsWith('scene/')) return false
  if (clean === 'scene/wrenn.js' || clean.startsWith('scene/vendor/') || clean.startsWith('scene/fonts/')) return false
  return true
}

export function writeJobFile(dir: string, rel: unknown, content: unknown): string {
  const full = safeJobPath(dir, rel)
  const clean = cleanRelative(rel)
  if (!writeAllowed(clean)) {
    throw new FileToolError('You may only write files in scene/ (not scene/wrenn.js, scene/vendor/ or scene/fonts/), caption.json and done.json.')
  }
  if (typeof content !== 'string') throw new FileToolError('content must be the whole file as text.')
  if (content.length > MAX_WRITE_CHARS) throw new FileToolError('That file is too big.')
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
  return clean
}
