// "Make it for me": Wrenn's guess of the template, size, length and vibe, from what the user gave.
// Plain rules, no AI. The screen shows the guess and everything can be changed.

import { rulesFor, type TemplateLength } from './templates'

export type Given = {
  photos: number
  recordings: number
  hasLogo: boolean
  // A website link or a project folder
  hasSource: boolean
  // Most of the user's own pictures are wider than tall
  wide: boolean
  // Hex colors of their website, page background first
  colors: string[]
}

export type Suggestion = {
  templateId: string
  size: 'reels' | 'youtube'
  length: TemplateLength
  vibe: 'playful' | 'clean' | 'bold' | 'calm'
}

export function suggest({ photos, recordings, hasLogo, hasSource, wide, colors }: Given): Suggestion {
  const screens = photos + recordings
  const templateId = !hasSource && screens === 0 && hasLogo ? 'logo-reveal' : !hasSource && screens >= 6 ? 'showreel' : 'feature-walkthrough'
  // One or two pictures don't fill 30 seconds
  const wanted: TemplateLength = !hasSource && screens < 3 ? '15' : '30'
  return {
    templateId,
    // Wide pictures without a link are mostly computer screens: those look best in a wide video
    size: wide && !hasSource ? 'youtube' : 'reels',
    length: fitLength(templateId, wanted),
    vibe: vibeFor(colors)
  }
}

/** The longest one the template offers that isn't longer than wanted, else its shortest */
export function fitLength(templateId: string, wanted: TemplateLength): TemplateLength {
  const offered = rulesFor(templateId).lengths
  return offered.filter((length) => Number(length) <= Number(wanted)).at(-1) ?? offered[0]
}

function vibeFor(colors: string[]): Suggestion['vibe'] {
  const all = colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map((hex) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    return { light: 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2], strong: Math.max(...rgb) - Math.min(...rgb) }
  })
  if (all.length === 0) return 'playful'
  // A dark page wants a loud video
  if (all[0].light < 0.2) return 'bold'
  const strongest = Math.max(...all.map((c) => c.strong))
  return strongest > 0.45 ? 'playful' : strongest > 0.2 ? 'calm' : 'clean'
}

// Parts of an address that say nothing about the brand
const NOT_A_NAME = new Set(['www', 'app', 'web', 'get', 'try', 'go', 'my', 'beta', 'demo'])

/** "https://app.my-shop.com/x" is "My Shop". Empty when there's no name in it. */
export function nameFromLink(link: string): string {
  try {
    const { hostname } = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`)
    if (!hostname.includes('.') || /^[\d.]+$/.test(hostname)) return ''
    const name = hostname.split('.').slice(0, -1).find((part) => !NOT_A_NAME.has(part)) ?? ''
    // Accents and other letters come as a code here ("café" is "xn--caf-dma"): no guess is better
    return name.startsWith('xn--') ? '' : nameFromFolder(name)
  } catch {
    return ''
  }
}

/** "my-shop" is "My Shop" */
export function nameFromFolder(name: string): string {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ')
    .slice(0, 40)
}

// "logo.png", "my-logo-dark.png", "AcmeLogo2.svg", "logotype.png". Not "logout.png" or "blogoverview.png".
const LOGO_NAME = /[Ll](?:ogo|OGO)(?:s|type|mark)?(?![a-z])/

/** One box for everything: a video is a recording, and the newest file that looks like a logo is the logo */
export function sortFiles<F extends { name: string }>(files: F[], before: F[], logo: F | undefined): { photos: F[]; recordings: F[]; logo: F[] } {
  const recordings = files.filter((file) => /\.(mp4|mov|webm)$/i.test(file.name))
  const pictures = files.filter((file) => !recordings.includes(file))
  const added = pictures.filter((file) => !before.includes(file) && (LOGO_NAME.test(file.name) || /\.svg$/i.test(file.name))).at(-1)
  const picked = added ?? (logo && pictures.includes(logo) ? logo : undefined)
  return { recordings, logo: picked ? [picked] : [], photos: pictures.filter((file) => file !== picked) }
}
