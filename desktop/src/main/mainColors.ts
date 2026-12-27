// Picks the main colors out of a picture's pixels. No electron here, so the tests can use it.

// Pixels more see-through than this don't count
const MIN_ALPHA = 200
// Below this it's white, grey or black, not a brand color (0 to 1)
const MIN_SATURATION = 0.35
const MIN_BRIGHTNESS = 0.25
// Colors closer than this on the color wheel (in degrees) count as the same one
const HUE_STEP = 24
// A color that covers less of the colored part than this is just an edge or a speck
const MIN_SHARE = 0.05

type Group = { count: number; red: number; green: number; blue: number }

// bitmap: 4 bytes per pixel, blue green red alpha (what Electron gives).
// Returns up to `max` hex colors, the one that covers the most first.
export function mainColors(bitmap: Uint8Array, max = 4): string[] {
  const groups = new Map<number, Group>()
  let colored = 0
  for (let i = 0; i + 3 < bitmap.length; i += 4) {
    const [blue, green, red, alpha] = [bitmap[i], bitmap[i + 1], bitmap[i + 2], bitmap[i + 3]]
    if (alpha < MIN_ALPHA) continue
    const high = Math.max(red, green, blue)
    const spread = high - Math.min(red, green, blue)
    if (high / 255 < MIN_BRIGHTNESS || spread / high < MIN_SATURATION) continue
    const turn = high === red ? ((green - blue) / spread + 6) % 6 : high === green ? (blue - red) / spread + 2 : (red - green) / spread + 4
    const key = Math.round((turn * 60) / HUE_STEP) % Math.round(360 / HUE_STEP)
    const group = groups.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 }
    group.count++
    group.red += red
    group.green += green
    group.blue += blue
    groups.set(key, group)
    colored++
  }
  const hex = (sum: number, count: number): string => Math.round(sum / count).toString(16).padStart(2, '0')
  return [...groups.values()]
    .filter((group) => group.count / colored >= MIN_SHARE)
    .sort((a, b) => b.count - a.count)
    .slice(0, max)
    .map(({ count, red, green, blue }) => `#${hex(red, count)}${hex(green, count)}${hex(blue, count)}`)
}
