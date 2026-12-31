// Names for the files Wrenn saves. Plain functions, no app window.

import { expect, test } from '@playwright/test'
import { fileNamePart, fileStamp } from '../src/main/fileName'
import { cutText, oneLine } from '../src/shared/text'

test('a brand name becomes a name Windows accepts', () => {
  expect(fileNamePart('Trackr', 'wrenn')).toBe('Trackr')
  expect(fileNamePart('  A/B: "the <best>"?  app* ', 'wrenn')).toBe('AB the best app')
  // Windows drops a dot or a space at the end, so the file would not be found again
  expect(fileNamePart('Acme Inc. ', 'wrenn')).toBe('Acme Inc')
  expect(fileNamePart('Ñandú 日本 🎉', 'wrenn')).toBe('Ñandú 日本 🎉')
  // It can never leave the videos folder
  expect(fileNamePart('..\\..\\secret', 'wrenn')).not.toMatch(/[\\/]/)
  for (const empty of ['', '   ', '???', '...']) expect(fileNamePart(empty, 'wrenn')).toBe('wrenn')
})

test('a long name is cut, but never through an emoji', () => {
  expect(fileNamePart('x'.repeat(99), 'wrenn')).toBe('x'.repeat(60))
  expect(fileNamePart(`${'x'.repeat(59)}🎉`, 'wrenn')).toBe('x'.repeat(59))
  expect(cutText('ab🎉', 4)).toBe('ab🎉')
  expect(cutText('ab🎉', 3)).toBe('ab')
  expect(cutText('ab', 9)).toBe('ab')
})

test('the time in a name sorts by date and has no colons', () => {
  expect(fileStamp()).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/)
})

test('oneLine: any text as one plain line', () => {
  expect(oneLine(' a\r\n b\t\u0000c\u2028d ')).toBe('a b c d')
  expect(oneLine('\n\t')).toBe('')
})
