// Phone view: where a phone app covers a video with its own buttons, name and caption.
// Our own rough boxes, in parts of the frame (0 to 1), not any app's real layout or icons.
// Apps change their screens now and then, so these numbers live here, in one place.
// Plain values only, so the screens and the main process can both import this file.

export type ZoneShape = 'reels' | 'feed'

export type PhoneZone = {
  id: string
  // Shown on the outline, in plain words
  label: string
  // Left, top, width and height, as parts of the frame (0 to 1)
  x: number
  y: number
  w: number
  h: number
  // 'dots': a column of round buttons, 'box': a plain rounded box
  look: 'box' | 'dots'
}

// A tall 9:16 video in a short video app (TikTok, Reels, Shorts)
const REELS: PhoneZone[] = [
  { id: 'top', label: 'Top tabs', x: 0.22, y: 0.03, w: 0.56, h: 0.05, look: 'box' },
  { id: 'buttons', label: 'Buttons', x: 0.85, y: 0.44, w: 0.12, h: 0.38, look: 'dots' },
  { id: 'caption', label: 'Name and caption', x: 0.04, y: 0.77, w: 0.76, h: 0.13, look: 'box' },
  { id: 'bar', label: 'App bar', x: 0, y: 0.93, w: 1, h: 0.07, look: 'box' }
]

// A 4:5 video in a feed: the profile grid cuts a little off each side,
// and the sound button sits low on the right
const FEED: PhoneZone[] = [
  { id: 'grid-left', label: 'Grid cut', x: 0, y: 0, w: 0.04, h: 1, look: 'box' },
  { id: 'grid-right', label: 'Grid cut', x: 0.96, y: 0, w: 0.04, h: 1, look: 'box' },
  { id: 'sound', label: 'Sound', x: 0.84, y: 0.88, w: 0.1, h: 0.07, look: 'box' }
]

export function phoneZones(shape: ZoneShape): PhoneZone[] {
  return shape === 'reels' ? REELS : FEED
}

// Which outline fits a video of this size, or null when apps don't cover it much
// (square and wide videos). Close enough counts: 720x1280 is still 9:16.
export function zoneShapeFor(width: number, height: number): ZoneShape | null {
  if (!(width > 0) || !(height > 0)) return null
  const ratio = width / height
  if (Math.abs(ratio - 9 / 16) < 0.04) return 'reels'
  if (Math.abs(ratio - 4 / 5) < 0.04) return 'feed'
  return null
}
