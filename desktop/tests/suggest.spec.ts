// "Make it for me": the rules behind Wrenn's guess (no app needed)

import { expect, test } from '@playwright/test'
import { fitLength, nameFromFolder, nameFromLink, sortFiles, suggest, type Given } from '../src/shared/suggest'
import { rulesFor } from '../src/shared/templates'

const nothing: Given = { photos: 0, recordings: 0, hasLogo: false, hasSource: false, wide: false, colors: [] }
const guess = (given: Partial<Given>): ReturnType<typeof suggest> => suggest({ ...nothing, ...given })

test('the template and length follow what was given', () => {
  expect(guess({ hasLogo: true })).toMatchObject({ templateId: 'logo-reveal', length: '15' })
  expect(guess({ hasSource: true })).toMatchObject({ templateId: 'feature-walkthrough', length: '30' })
  expect(guess({ hasSource: true, hasLogo: true, photos: 8 })).toMatchObject({ templateId: 'feature-walkthrough', length: '30' })
  expect(guess({ photos: 2 })).toMatchObject({ templateId: 'feature-walkthrough', length: '15' })
  expect(guess({ photos: 2, recordings: 1 })).toMatchObject({ templateId: 'feature-walkthrough', length: '30' })
  expect(guess({ photos: 5 }).templateId).toBe('feature-walkthrough')
  expect(guess({ photos: 6 })).toMatchObject({ templateId: 'showreel', length: '30' })
})

test('the guess is always one the template offers', () => {
  for (const hasSource of [true, false])
    for (const hasLogo of [true, false])
      for (const photos of [0, 1, 3, 6, 20]) {
        const { templateId, length } = guess({ hasSource, hasLogo, photos })
        expect(rulesFor(templateId).lengths).toContain(length)
      }
  expect(fitLength('logo-reveal', '60')).toBe('15')
  expect(fitLength('product-explainer', '60')).toBe('60')
  // The nearest one, not the first
  expect(fitLength('showreel', '60')).toBe('30')
  expect(fitLength('product-explainer', '15')).toBe('30')
})

test('wide pictures get a wide video, but a link stays tall', () => {
  expect(guess({ photos: 3, wide: true }).size).toBe('youtube')
  expect(guess({ photos: 3 }).size).toBe('reels')
  expect(guess({ photos: 3, wide: true, hasSource: true }).size).toBe('reels')
})

test('the vibe follows the colors', () => {
  expect(guess({}).vibe).toBe('playful')
  expect(guess({ colors: ['#0b1020', '#ff3366'] }).vibe).toBe('bold')
  expect(guess({ colors: ['#ffffff', '#ff5a1f'] }).vibe).toBe('playful')
  expect(guess({ colors: ['#ffffff', '#9db8a5', '#8fa3b0'] }).vibe).toBe('clean')
  expect(guess({ colors: ['#ffffff', '#7fb89a'] }).vibe).toBe('calm')
  expect(guess({ colors: ['nonsense'] }).vibe).toBe('playful')
})

test('a brand name from a link or a folder', () => {
  expect(nameFromLink('trackr.app')).toBe('Trackr')
  expect(nameFromLink('https://www.my-shop.com/pricing?x=1')).toBe('My Shop')
  expect(nameFromLink('https://app.trackr.io')).toBe('Trackr')
  expect(nameFromLink('http://127.0.0.1:4000/')).toBe('')
  expect(nameFromLink('not a link')).toBe('')
  expect(nameFromLink('café.com')).toBe('')
  expect(nameFromFolder('habit_tracker-v2')).toBe('Habit Tracker V2')
})

test('files find their place: recordings, one logo, and the rest are pictures', () => {
  const names = (files: string[], before: string[] = [], logo?: string): string[][] => {
    const all = [...new Set([...before, ...files])].map((name) => ({ name }))
    const get = (list: string[]) => list.map((name) => all.find((file) => file.name === name)!)
    const sorted = sortFiles(get(files), get(before), logo ? get([logo])[0] : undefined)
    return [sorted.photos, sorted.recordings, sorted.logo].map((list) => list.map((file) => file.name))
  }
  expect(names(['a.png', 'demo.MOV', 'my-logo.png'])).toEqual([['a.png'], ['demo.MOV'], ['my-logo.png']])
  for (const logo of ['logo.png', 'AcmeLogo2.png', 'acmelogo-dark.webp', 'logotype.png', 'LOGO.PNG', 'mark.svg']) expect(names([logo])[2], logo).toEqual([logo])
  for (const other of ['logout-screen.png', 'blogoverview.png', 'blog.png', 'login.png']) expect(names([other])[0], other).toEqual([other])
  // The logo they have stays the logo when more files come, until a newer one or until it's removed
  expect(names(['a.png', 'brandmark.png', 'b.png'], ['a.png', 'brandmark.png'], 'brandmark.png')).toEqual([['a.png', 'b.png'], [], ['brandmark.png']])
  expect(names(['brandmark.png', 'logo.png'], ['brandmark.png'], 'brandmark.png')).toEqual([['brandmark.png'], [], ['logo.png']])
  expect(names(['a.png'], ['a.png', 'logo.png'], 'logo.png')).toEqual([['a.png'], [], []])
})
