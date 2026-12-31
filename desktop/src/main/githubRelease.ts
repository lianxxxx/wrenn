// "From a GitHub release": the user pastes a release (or repo) link, and Wrenn reads the release
// notes from GitHub's public API, so the video can say "What's new in v1.2".
// - Only api.github.com, only the repo and tag from the link: no key, nothing about the user.
// - The notes become a few short plain lines (cleanNotes), and the AI is told they're content,
//   never instructions (releaseSection in jobs/).
// No Electron in here, so the tests can run it without an app window.

import { MAX_CHANGE_CHARS, MAX_RELEASE_CHANGES, type ReleaseInfo } from '../shared/release'
import { cutText } from '../shared/text'

const BAD_LINK = 'Paste a GitHub release or repo link, like https://github.com/you/app/releases/tag/v1.0'
const NOT_FOUND = "Couldn't find a release there. Check the link, and that the repo is public and has a release."
const BUSY = 'GitHub is busy right now. Try again in a few minutes.'
const OFFLINE = "Couldn't reach GitHub. Check your internet connection."
const FAILED = "Couldn't read that release. Try again in a bit."
const NO_NOTES = 'That release has no notes to show. Add a few lines to it on GitHub, or use another release.'

const TIMEOUT_MS = 15_000
// Release notes bigger than this are cut before reading
const MAX_BODY_CHARS = 50_000
// One line of notes is never this long. Endless ones would make the clean-up below freeze Wrenn.
const MAX_LINE_CHARS = 2000

// Where the API lives. Tests point Wrenn at a fake server on this computer with
// WRENN_TEST_GITHUB_API, and only an address on this computer is accepted (like ElevenLabs).
function apiBase(): string {
  const test = process.env.WRENN_TEST_GITHUB_API
  if (test && /^http:\/\/127\.0\.0\.1:\d+$/.test(test)) return test
  return 'https://api.github.com'
}

export type GithubLink = { owner: string; repo: string; tag?: string }

// "github.com/you/app/releases/tag/v1.0" -> { owner: 'you', repo: 'app', tag: 'v1.0' }.
// A repo link has no tag (then Wrenn reads the latest release). null for anything else.
export function parseGithubLink(input: unknown): GithubLink | null {
  if (typeof input !== 'string') return null
  let text = input.trim()
  if (!text || text.length > 300) return null
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 2) return null
  const owner = parts[0]
  const repo = parts[1].replace(/\.git$/i, '')
  if (!/^[A-Za-z0-9-]{1,39}$/.test(owner)) return null
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === '.' || repo === '..') return null
  if (parts[2] === 'releases' && parts[3] === 'tag') {
    if (!parts[4]) return null
    let tag: string
    try {
      // A tag can have slashes in it, like "app/v1.0"
      tag = decodeURIComponent(parts.slice(4).join('/'))
    } catch {
      return null
    }
    if (tag.length > 100) return null
    return { owner, repo, tag }
  }
  return { owner, repo }
}

// Release notes (Markdown) -> at most 8 short plain lines.
// Headings, pictures, HTML, links' addresses, "by @name in <link>" credits, "Full Changelog"
// and the "New Contributors" list are dropped. Only the words of each change are kept.
export function cleanNotes(markdown: unknown): string[] {
  if (typeof markdown !== 'string') return []
  const lines: string[] = []
  let skipping = false
  for (const raw of markdown.slice(0, MAX_BODY_CHARS).split(/\r?\n/)) {
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw)
    if (heading) {
      skipping = /new contributors/i.test(heading[1])
      continue
    }
    if (skipping) continue
    if (/full changelog/i.test(raw) || /made their first contribution/i.test(raw)) continue
    const line = raw
      .slice(0, MAX_LINE_CHARS)
      // Pictures, then links (keep their words), then HTML tags
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]*>/g, ' ')
      // "by @lian in https://..." credits, then any other address or @name
      .replace(/\s+by\s+@[\w-]+(\s+in\s+\S+)?/gi, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/(^|\s)@[\w-]+/g, ' ')
      // List marks at the start: "- ", "* ", "1. "
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      // Bold, italics and code marks
      .replace(/\*\*|__|`/g, '')
      // The box of a to-do list, and a line that only divides (---)
      .replace(/^\s*\[[ xX]\]\s+/, '')
      .replace(/^[\s*_=-]+$/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (line.length < 2) continue
    const short = cutText(line, MAX_CHANGE_CHARS).trim()
    if (!lines.includes(short)) lines.push(short)
    if (lines.length === MAX_RELEASE_CHANGES) break
  }
  return lines
}

// Reads the release the link points to (or the repo's latest). Throws a plain message.
export async function readRelease(input: unknown, base = apiBase()): Promise<ReleaseInfo> {
  const link = parseGithubLink(input)
  if (!link) throw new Error(BAD_LINK)
  const path = link.tag
    ? `/repos/${link.owner}/${link.repo}/releases/tags/${encodeURIComponent(link.tag)}`
    : `/repos/${link.owner}/${link.repo}/releases/latest`

  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'Wrenn' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new Error(OFFLINE)
  }
  if (response.status === 404) throw new Error(NOT_FOUND)
  if (response.status === 403 || response.status === 429) throw new Error(BUSY)
  if (!response.ok) throw new Error(FAILED)

  let data: Record<string, unknown>
  try {
    data = (await response.json()) as Record<string, unknown>
  } catch {
    throw new Error(FAILED)
  }
  const version = typeof data.tag_name === 'string' ? data.tag_name.trim().slice(0, 100) : ''
  if (!version) throw new Error(FAILED)
  const changes = cleanNotes(data.body)
  if (changes.length === 0) throw new Error(NO_NOTES)
  const repo = `${link.owner}/${link.repo}`
  const url =
    typeof data.html_url === 'string' && data.html_url.startsWith('https://github.com/') && data.html_url.length <= 300
      ? data.html_url
      : `https://github.com/${repo}/releases`
  const name = typeof data.name === 'string' ? data.name.replace(/\s+/g, ' ').trim().slice(0, 100) : ''
  return { repo, version, name, url, changes }
}
