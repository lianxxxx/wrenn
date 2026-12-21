// "From a GitHub release": what Wrenn read from a public GitHub release.
// Plain values only, so the screens and the main process can both import this file.

export type ReleaseInfo = {
  // "owner/repo"
  repo: string
  // The release's tag, like "v1.2.0"
  version: string
  // The release's title, like "Wrenn 1.2". Can be empty.
  name: string
  // The release page on github.com
  url: string
  // The changes, as short plain lines (at most 8)
  changes: string[]
}

export const MAX_RELEASE_CHANGES = 8
export const MAX_CHANGE_CHARS = 140

function text(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max)
      .trim()
  )
}

// Checks a release that came from the page: plain short text only. null if nothing usable.
export function cleanReleaseInfo(input: unknown): ReleaseInfo | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const r = input as Record<string, unknown>
  const repo = text(r.repo, 140)
  if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repo)) return null
  const version = text(r.version, 100)
  if (!version) return null
  const changes = (Array.isArray(r.changes) ? r.changes : [])
    .map((c) => text(c, MAX_CHANGE_CHARS))
    .filter((c) => c !== '')
    .slice(0, MAX_RELEASE_CHANGES)
  if (changes.length === 0) return null
  const url = typeof r.url === 'string' && r.url.length <= 300 && r.url.startsWith('https://github.com/') ? r.url : `https://github.com/${repo}/releases`
  return { repo, version, name: text(r.name, 100), url, changes }
}
