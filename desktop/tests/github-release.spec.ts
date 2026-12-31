// "What's new" from a GitHub release: the user pastes a release (or repo) link, Wrenn reads the
// release notes from GitHub's public API (no key, nothing about the user is sent) and the video
// becomes "What's new in vX". These tests never call the real GitHub: a fake server on 127.0.0.1
// answers instead.

import { expect, test } from '@playwright/test'
import { createServer, type Server } from 'http'
import { type AddressInfo } from 'net'
import { cleanNotes, parseGithubLink, readRelease } from '../src/main/githubRelease'
import { launchApp, makeTempDirs, removeTempDirs, seedSettings } from './helpers'

test('release and repo links are understood, anything else is turned down', () => {
  expect(parseGithubLink('https://github.com/lianxxxx/wrenn/releases/tag/v1.2.0')).toEqual({ owner: 'lianxxxx', repo: 'wrenn', tag: 'v1.2.0' })
  expect(parseGithubLink('github.com/lianxxxx/wrenn')).toEqual({ owner: 'lianxxxx', repo: 'wrenn' })
  expect(parseGithubLink('https://github.com/lianxxxx/wrenn.git')).toEqual({ owner: 'lianxxxx', repo: 'wrenn' })
  expect(parseGithubLink('https://github.com/lianxxxx/wrenn/releases')).toEqual({ owner: 'lianxxxx', repo: 'wrenn' })
  expect(parseGithubLink('https://github.com/lianxxxx/wrenn/releases/latest')).toEqual({ owner: 'lianxxxx', repo: 'wrenn' })
  expect(parseGithubLink('https://www.github.com/a-b/c.d_e/')).toEqual({ owner: 'a-b', repo: 'c.d_e' })
  expect(parseGithubLink('https://github.com/a/b/releases/tag/release%201')).toEqual({ owner: 'a', repo: 'b', tag: 'release 1' })
  expect(parseGithubLink('https://github.com/a/b/releases/tag/app/v1.0')).toEqual({ owner: 'a', repo: 'b', tag: 'app/v1.0' })
  expect(parseGithubLink('https://github.com/a/b/releases/tag/%40a%2Fui%401.0')).toEqual({ owner: 'a', repo: 'b', tag: '@a/ui@1.0' })
  for (const bad of ['', 'https://gitlab.com/a/b', 'https://github.com/a', 'https://evil.com/github.com/a/b', 'ftp://github.com/a/b', 'https://github.com/a/../b', 'https://user:pw@github.com/a/b', 42, 'https://github.com/a/b/releases/tag/' + 'x'.repeat(300)]) {
    expect(parseGithubLink(bad), String(bad)).toBeNull()
  }
})

test('release notes become short plain lines: no headings, links, pictures, HTML or credits', () => {
  const notes = [
    "## What's Changed",
    '* Add dark mode by @lian in https://github.com/a/b/pull/12',
    '- **Faster** renders (2x) [docs](https://example.com)',
    '![screenshot](https://example.com/a.png)',
    '<img src="x.png"> <b>Export</b> all sizes at once',
    '1. Fix the `Save` button',
    '',
    '**Full Changelog**: https://github.com/a/b/compare/v1...v2',
    '## New Contributors',
    '* @sam made their first contribution in https://github.com/a/b/pull/9'
  ].join('\n')
  expect(cleanNotes(notes)).toEqual(['Add dark mode', 'Faster renders (2x) docs', 'Export all sizes at once', 'Fix the Save button'])
  // At most 8 changes, each kept short
  const many = Array.from({ length: 20 }, (_, i) => `- Change ${i} ${'word '.repeat(60)}`).join('\n')
  const cleaned = cleanNotes(many)
  expect(cleaned).toHaveLength(8)
  for (const line of cleaned) expect(line.length).toBeLessThanOrEqual(140)
  expect(cleanNotes('')).toEqual([])
  // Never half an emoji, a dividing line or the box of a to-do list
  expect(cleanNotes(`- ${'a'.repeat(139)}🎉`)).toEqual(['a'.repeat(139)])
  expect(cleanNotes('- [x] Dark mode\n---\n***\n* * *\n- [ ] Export')).toEqual(['Dark mode', 'Export'])
})

// A fake GitHub API. found: a release, missing: 404, busy: 403 rate limit
function fakeGithub(): Promise<{ server: Server; base: string; paths: string[] }> {
  const paths: string[] = []
  const server = createServer((req, res) => {
    paths.push(req.url ?? '')
    if (req.url === '/repos/lian/wrenn/releases/latest' || req.url === '/repos/lian/wrenn/releases/tags/v1.2.0') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ tag_name: 'v1.2.0', name: 'Wrenn 1.2', published_at: '2026-12-20T10:00:00Z', html_url: 'https://github.com/lian/wrenn/releases/tag/v1.2.0', body: '## Changes\n- Launch pack\n- Phone view\n- Post captions' }))
    } else if (req.url?.startsWith('/repos/busy/')) {
      res.writeHead(403, { 'content-type': 'application/json', 'x-ratelimit-remaining': '0' })
      res.end('{"message":"API rate limit exceeded"}')
    } else {
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end('{"message":"Not Found"}')
    }
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, paths })))
}

test('reads a release from the API: latest, a tag, not found, and rate limited', async () => {
  const { server, base, paths } = await fakeGithub()
  try {
    const latest = await readRelease('https://github.com/lian/wrenn', base)
    expect(latest).toEqual({ repo: 'lian/wrenn', version: 'v1.2.0', name: 'Wrenn 1.2', url: 'https://github.com/lian/wrenn/releases/tag/v1.2.0', changes: ['Launch pack', 'Phone view', 'Post captions'] })
    const tagged = await readRelease('github.com/lian/wrenn/releases/tag/v1.2.0', base)
    expect(tagged.version).toBe('v1.2.0')
    expect(paths).toEqual(['/repos/lian/wrenn/releases/latest', '/repos/lian/wrenn/releases/tags/v1.2.0'])
    await expect(readRelease('https://github.com/lian/nothing', base)).rejects.toThrow("Couldn't find a release there.")
    await expect(readRelease('https://github.com/busy/repo', base)).rejects.toThrow('GitHub is busy right now. Try again in a few minutes.')
    await expect(readRelease('https://gitlab.com/a/b', base)).rejects.toThrow('Paste a GitHub release or repo link')
  } finally {
    server.close()
  }
})

test('step 3: paste a release link, see the version and changes, and clear it', async () => {
  const { server, base } = await fakeGithub()
  const dirs = makeTempDirs()
  try {
    seedSettings(dirs, { setupDone: true })
    const { app, page } = await launchApp(dirs, { hideClaude: true, githubApiUrl: base })
    try {
      await page.getByRole('button', { name: /Make from a template/ }).click()
      await page.getByRole('button', { name: /Product launch/ }).click()
      await page.getByRole('button', { name: 'Next' }).click()
      await expect(page.getByRole('heading', { name: 'Add your stuff' })).toBeVisible()
      await page.getByLabel('GitHub release (optional)').fill('https://github.com/lian/wrenn/releases/tag/v1.2.0')
      await page.getByRole('button', { name: 'Read release' }).click()
      const found = page.getByRole('region', { name: 'From your release' })
      await expect(found).toContainText('v1.2.0')
      await expect(found).toContainText('Phone view')
      await found.getByRole('button', { name: "Don't use this release" }).click()
      await expect(found).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeTempDirs(dirs)
    server.close()
  }
})

test("endless release notes can't freeze Wrenn", () => {
  const started = Date.now()
  cleanNotes('!['.repeat(25_000))
  cleanNotes('['.repeat(50_000))
  expect(Date.now() - started).toBeLessThan(1000)
})
