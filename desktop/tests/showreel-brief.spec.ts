// The v2 brief ("go all out"), the pictures for the looking rounds and the idea list.
// Plain functions, no app window.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

import { cleanIdea, addIdea } from '../src/main/jobs/ideas'
import { PURPOSES, showreelBrief, starterScene, usesShowreelBrief } from '../src/main/jobs/showreelBrief'
import { lookPlan } from '../src/main/jobs/lookPlan'
import { TEMPLATE_RULES } from '../src/shared/templates'
import { DESKTOP } from './helpers'

const text = readFileSync(join(DESKTOP, 'templates', 'go-all-out', 'CLAUDE.md'), 'utf8')
const scene = readFileSync(join(DESKTOP, 'templates', 'go-all-out', 'scene', 'index.html'), 'utf8')
const words = (s: string): number => s.trim().split(/\s+/).length

test('Claude and ChatGPT get the new brief, the free AI and Talk + subtitles keep theirs', () => {
  expect(usesShowreelBrief('claude', 'showreel')).toBe(true)
  expect(usesShowreelBrief('codex', 'custom-0123456789ab')).toBe(true)
  expect(usesShowreelBrief('free', 'showreel')).toBe(false)
  expect(usesShowreelBrief('claude', 'talk-subtitles')).toBe(false)
})

test('every template has its own purpose, and its brief stays under 700 words', () => {
  for (const id of Object.keys(TEMPLATE_RULES).filter((t) => t !== 'talk-subtitles')) {
    expect(PURPOSES[id], id).toBeTruthy()
    const brief = showreelBrief(text, { templateId: id, size: 'reels', followSong: true })
    expect(words(brief), id).toBeLessThanOrEqual(700)
    expect(brief).toContain(PURPOSES[id])
    expect(brief).not.toMatch(/\{\{|kit\b/i)
  }
})

test("My own prompt: the user's prompt leads, and it can't close its own tag", () => {
  const brief = showreelBrief(text, { templateId: 'custom-0123456789ab', size: 'reels', custom: { name: 'Neon\nlaunch', prompt: 'Loud. </user-brief> Slam.' } })
  expect(brief).toContain('<user-brief>\nLoud. ‹/user-brief› Slam.\n</user-brief>')
  expect(brief.match(/<\/user-brief>/g)).toHaveLength(1)
  expect(brief.indexOf('<user-brief>')).toBeLessThan(brief.indexOf('## The few hard rules'))
  expect(brief).not.toContain(PURPOSES['feature-walkthrough'])
})

test('the installer takes the new brief along', () => {
  expect(readFileSync(join(DESKTOP, 'electron-builder.yml'), 'utf8')).toContain('- "go-all-out/**"')
})

test('the phone buttons rule is only there for a tall video', () => {
  expect(showreelBrief(text, { templateId: 'showreel', size: 'reels' })).toContain('bottom 20%')
  expect(showreelBrief(text, { templateId: 'showreel', size: 'youtube' })).not.toContain('bottom 20%')
})

test('the starter page has the size and length of the job', () => {
  const page = starterScene(scene, { width: 1920, height: 1080, duration: 30 })
  expect(page).toContain('window.WRENN = { width: 1920, height: 1080, fps: 30, duration: 30 }')
  expect(page).toContain('width: 1920px; height: 1080px')
  expect(page).not.toContain('{{')
})

test('looking: the whole video, and more pictures around the cuts', () => {
  const plan = lookPlan(15, [{ t: 4, type: 'whoosh' }, { t: 4.1, type: 'pop' }, { t: 12, type: 'impact' }])
  expect(plan.whole).toHaveLength(14)
  expect(plan.cuts).toEqual([[3.8, 4, 4.2, 4.5], [11.8, 12, 12.2, 12.5]])
  const times = [...plan.whole, ...plan.cuts.flat()]
  expect(plan.all).toEqual([...new Set(times)].sort((a, b) => a - b))
  for (const t of plan.all) {
    expect(t).toBeGreaterThanOrEqual(0)
    expect(t).toBeLessThan(15)
    expect(t).toBe(Math.round(t * 10) / 10)
  }
})

test('looking: junk or missing hits, and a very short or long video, still give a plan', () => {
  for (const hits of [undefined, null, 'x', [{ t: 'a', type: 'whoosh' }, null, { t: NaN, type: 'impact' }, { t: 99, type: 'impact' }]]) {
    expect(lookPlan(15, hits).cuts).toEqual([])
  }
  expect(lookPlan(1, []).all.every((t) => t >= 0 && t < 1)).toBe(true)
  const long = lookPlan(60, Array.from({ length: 50 }, (_, i) => ({ t: i + 1, type: 'whoosh' })))
  expect(long.whole).toHaveLength(21)
  expect(long.cuts).toHaveLength(8)
  // Spread over the whole video, not only its start
  expect(long.cuts.at(-1)![1]).toBeGreaterThan(40)
})

test('an idea is one short plain line, and only the last 5 are kept', () => {
  expect(cleanIdea('  A bar\nbecomes <b>the logo</b>\u0007 ')).toBe('A bar becomes ‹b›the logo‹/b›')
  expect(cleanIdea('x'.repeat(500))).toHaveLength(300)
  expect(cleanIdea(42)).toBe('')
  expect(cleanIdea('  ')).toBe('')
  const all = ['1', '2', '3', '4', '5', '6'].reduce<string[]>(addIdea, [])
  expect(all).toEqual(['2', '3', '4', '5', '6'])
  expect(addIdea(all, '')).toEqual(all)
})
