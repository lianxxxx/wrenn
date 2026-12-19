// Subtitles: the choices the user makes, shared by the screens and the main process.
// Plain values only, so the renderer, main and the tests can all import this file.

/** Plain: just the words with a thin outline. Box: the words on a solid box. */
export type SubtitleStyle = 'plain' | 'box'

/** Low: above where TikTok and Reels put their buttons. Middle: a bit under the middle. */
export type SubtitlePosition = 'low' | 'middle'

export type SubtitleSettings = {
  on: boolean
  style: SubtitleStyle
  /** Text color, as #rrggbb */
  color: string
  position: SubtitlePosition
}

/** Off by default. White text works on almost any video. */
export const DEFAULT_SUBTITLES: SubtitleSettings = { on: false, style: 'plain', color: '#ffffff', position: 'low' }

/** The colors offered after the user's brand color */
export const SUBTITLE_COLORS: { name: string; color: string }[] = [
  { name: 'White', color: '#ffffff' },
  { name: 'Yellow', color: '#ffd60a' },
  { name: 'Black', color: '#111111' }
]

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

/** Checks what a screen sent. Anything odd falls back to the default, and "on" must be exactly true. */
export function parseSubtitleSettings(input: unknown): SubtitleSettings {
  const r = (input ?? {}) as Record<string, unknown>
  return {
    on: r.on === true,
    style: r.style === 'box' ? 'box' : 'plain',
    color: isHexColor(r.color) ? r.color.toLowerCase() : DEFAULT_SUBTITLES.color,
    position: r.position === 'middle' ? 'middle' : 'low'
  }
}
