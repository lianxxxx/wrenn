// "Make it for me": the rules behind Wrenn's guess (no app needed)

import { expect, test } from '@playwright/test'
import { fitLength, nameFromFolder, nameFromLink, suggest, type Given } from '../src/shared/suggest'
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
  expect(nameFromFolder('habit_tracker-v2')).toBe('Habit Tracker V2')
})
