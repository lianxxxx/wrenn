// The logo's real colors, read from its pixels. The AI gets them in brief.json, so a model that
// can't see pictures (many free ones) uses the brand's colors instead of guessing.

import { nativeImage } from 'electron'

import { mainColors } from './mainColors'

// Big enough to tell the colors apart, small enough to be instant
const SAMPLE_WIDTH = 96

// [] when the picture can't be read (an SVG, for example) or has no real color
export function logoColors(file: string): string[] {
  try {
    const image = nativeImage.createFromPath(file)
    if (image.isEmpty()) return []
    return mainColors(image.resize({ width: SAMPLE_WIDTH }).toBitmap())
  } catch {
    return []
  }
}
