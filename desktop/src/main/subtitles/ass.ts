// Writes subtitle lines as an .ass file, the format ffmpeg's "ass" filter (libass) burns into
// a video. Pure functions, so the tests can read the file without making a video.
//
// Why .ass and not .srt: .ass carries the look (font, size, color, outline or box, where it sits),
// so the same file gives the same subtitles on every computer.

import type { SubtitleSettings } from '../../shared/subtitles'
import { LINE_RULES, type Line, type LineRules } from './lines'

/** The font shipped with Wrenn (resources/fonts/Figtree-Bold.ttf). libass finds it by this name. */
export const SUBTITLE_FONT = 'Figtree'

export type AssLook = Pick<SubtitleSettings, 'style' | 'color' | 'position'> & { width: number; height: number }

/** Text size: about 4.5% of the video's height. Readable on a phone, not shouting. */
export function fontSize(height: number): number {
  return Math.round(height * 0.045)
}

/**
 * How far the line's bottom sits above the bottom of the video.
 * Low: tall videos (TikTok, Reels, Stories, feed) keep the bottom 22% free for the app's
 * caption, name and buttons. Wide videos only need a little room.
 * Middle: just under the middle, out of the way of a face in the top half.
 */
export function bottomMargin(width: number, height: number, position: SubtitleSettings['position']): number {
  if (position === 'middle') return Math.round(height * 0.38)
  const tall = height > width
  return Math.round(height * (tall ? 0.22 : 0.1))
}

/**
 * Where the subtitles can show (pixels from the top), room for two lines plus some air.
 * The AI keeps this band free in the "Talk + subtitles" template.
 */
export function subtitleBand(width: number, height: number, position: SubtitleSettings['position']): { top: number; bottom: number } {
  const size = fontSize(height)
  const air = Math.round(size * 0.5)
  const bottom = height - bottomMargin(width, height, position)
  return { top: bottom - Math.round(size * 1.25) * 2 - air, bottom: bottom + air }
}

/**
 * Line rules for a video size: as many letters as fit on one row between the side margins
 * (Figtree Bold is about 0.55 of its size wide per letter), never more than 32.
 * A tall 1080x1920 video fits about 18, a wide one the full 32.
 */
export function lineRulesFor(width: number, height: number): LineRules {
  const room = width * 0.8
  return { ...LINE_RULES, maxChars: Math.min(LINE_RULES.maxChars, Math.floor(room / (fontSize(height) * 0.55))) }
}

/** #rrggbb to the .ass color &HAABBGGRR (alpha 00 = solid, FF = see-through) */
export function assColor(hex: string, alpha = 0): string {
  const h = hex.replace('#', '')
  const two = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0')
  return `&H${two(alpha)}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase()
}

/** True for light colors (white, yellow), so the outline or box goes dark, and the other way round */
export function isLight(hex: string): boolean {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5
}

/** Seconds to .ass time: H:MM:SS.cc */
export function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100))
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const s = Math.floor((cs % 6000) / 100)
  const c = cs % 100
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${h}:${two(m)}:${two(s)}.${two(c)}`
}

/** Text safe for an .ass line: no new lines, and { } \ can't start style codes */
export function assText(text: string): string {
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\u29F5')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .trim()
}

/** The whole .ass file */
export function writeAss(lines: Line[], look: AssLook): string {
  const size = fontSize(look.height)
  const light = isLight(look.color)
  const text = assColor(look.color)
  // Plain: a thin outline in the opposite shade, so the words read on any picture
  // Box: a solid box behind the words (BorderStyle 3), its padding is the "outline"
  const box = look.style === 'box'
  const edge = box ? assColor(light ? '#111111' : '#ffffff', 0x30) : assColor(light ? '#000000' : '#ffffff')
  const outline = box ? Math.round(size * 0.28) : Math.max(2, Math.round(size * 0.07))
  // Keep 10% free on both sides, so no line runs into the corners
  const side = Math.round(look.width * 0.1)
  const marginV = bottomMargin(look.width, look.height, look.position)

  const style = [
    'Default',
    SUBTITLE_FONT,
    size,
    text, // PrimaryColour
    text, // SecondaryColour
    edge, // OutlineColour (the box color in Box style)
    '&H00000000', // BackColour (shadow, not used)
    -1, // Bold
    0, // Italic
    0, // Underline
    0, // StrikeOut
    100, // ScaleX
    100, // ScaleY
    0, // Spacing
    0, // Angle
    box ? 3 : 1, // BorderStyle
    outline, // Outline
    0, // Shadow (no drop shadows)
    2, // Alignment: bottom middle
    side, // MarginL
    side, // MarginR
    marginV, // MarginV
    1 // Encoding
  ].join(',')

  const events = lines
    .filter((l) => l.end > l.start && assText(l.text) !== '')
    .map((l) => `Dialogue: 0,${assTime(l.start)},${assTime(l.end)},Default,,0,0,0,,${assText(l.text)}`)

  return [
    '[Script Info]',
    '; Made by Wrenn',
    'ScriptType: v4.00+',
    `PlayResX: ${look.width}`,
    `PlayResY: ${look.height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: ${style}`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    ''
  ].join('\n')
}

/**
 * A path written inside an ffmpeg filter. Backslashes become slashes, and the characters the
 * filter reader treats as special (: ' \ , ; [ ]) are escaped, so "C:\Users\..." works.
 */
export function filterPath(path: string): string {
  const slashes = path.replace(/\\/g, '/')
  // Level 1: the option value (inside the filter's own arguments)
  const level1 = slashes.replace(/[\\':]/g, (c) => `\\${c}`)
  // Level 2: the filter graph around it
  return level1.replace(/[\\'[\],;]/g, (c) => `\\${c}`)
}

/** The ffmpeg filter that burns an .ass file, with Wrenn's own fonts folder */
export function assFilter(assFile: string, fontsDir: string): string {
  return `ass=filename=${filterPath(assFile)}:fontsdir=${filterPath(fontsDir)}`
}
