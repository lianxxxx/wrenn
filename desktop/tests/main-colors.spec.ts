// The logo's colors for the AI (src/main/mainColors.ts), from plain pixels: no app, no pictures.

import { expect, test } from '@playwright/test'

import { mainColors } from '../src/main/mainColors'

// [count, red, green, blue, alpha] -> the pixels the way Electron gives them (blue first)
function pixels(...runs: [number, number, number, number, number?][]): Uint8Array {
  return Uint8Array.from(runs.flatMap(([count, r, g, b, a = 255]) => Array.from({ length: count }, () => [b, g, r, a]).flat()))
}

test('the biggest color first, without white, black, grey and see-through pixels', () => {
  const logo = pixels([500, 255, 255, 255], [200, 0, 0, 0], [90, 120, 120, 125], [40, 0, 200, 0, 0], [60, 220, 38, 38], [30, 255, 183, 3])
  expect(mainColors(logo)).toEqual(['#dc2626', '#ffb703'])
})

test('specks are left out, and there is a most', () => {
  expect(mainColors(pixels([98, 220, 38, 38], [2, 0, 80, 255]))).toEqual(['#dc2626'])
  const rainbow = pixels([50, 255, 0, 0], [40, 255, 255, 0], [30, 0, 255, 0], [20, 0, 255, 255], [15, 0, 0, 255])
  expect(mainColors(rainbow)).toEqual(['#ff0000', '#ffff00', '#00ff00', '#00ffff'])
})

test('a black and white logo has no brand color', () => {
  expect(mainColors(pixels([10, 0, 0, 0], [10, 255, 255, 255]))).toEqual([])
  expect(mainColors(new Uint8Array())).toEqual([])
})
