// Text on screen from the editor, written as an .ass file (the same format as the subtitles,
// burned in by ffmpeg's "ass" filter with Wrenn's own Figtree font). Pure, so tests can read it.
//
// Bigger than subtitles (a title, not a line of talk). Always centered left to right, with
// room on both sides, so nothing runs into a corner. Top and bottom keep clear of the parts
// TikTok and Reels cover with their own buttons and captions.

import type { TextClip, TextPosition } from '../../shared/timeline'
import { assColor, assText, assTime, bottomMargin, isLight, SUBTITLE_FONT } from '../subtitles/ass'

/** Text size: about 6.5% of the shorter side. Big enough to read on mute. */
export function textSize(width: number, height: number): number {
  return Math.round(Math.min(width, height) * 0.065)
}

// .ass alignment (numpad) and the distance from the top or bottom edge
function place(position: TextPosition, width: number, height: number): { alignment: number; marginV: number } {
  const tall = height > width
  if (position === 'top') return { alignment: 8, marginV: Math.round(height * (tall ? 0.14 : 0.1)) }
  if (position === 'middle') return { alignment: 5, marginV: 0 }
  return { alignment: 2, marginV: bottomMargin(width, height, 'low') }
}

/** The whole .ass file for the editor's text, sized for a video of width x height */
export function writeTextAss(clips: TextClip[], frame: { width: number; height: number }): string {
  const { width, height } = frame
  const size = textSize(width, height)
  const side = Math.round(width * 0.1)

  const styles = clips.map((c, i) => {
    const light = isLight(c.color)
    const box = c.style === 'box'
    const edge = box ? assColor(light ? '#111111' : '#ffffff', 0x30) : assColor(light ? '#000000' : '#ffffff')
    const outline = box ? Math.round(size * 0.28) : Math.max(2, Math.round(size * 0.07))
    const { alignment, marginV } = place(c.position, width, height)
    const color = assColor(c.color)
    return `Style: T${i},${SUBTITLE_FONT},${size},${color},${color},${edge},&H00000000,-1,0,0,0,100,100,0,0,${box ? 3 : 1},${outline},0,${alignment},${side},${side},${marginV},1`
  })

  // A short fade in and out, so the text doesn't pop
  const events = clips
    .map((c, i) => ({ c, i, words: assText(c.text) }))
    .filter(({ c, words }) => c.end > c.at && words !== '')
    .map(({ c, i, words }) => `Dialogue: 0,${assTime(c.at)},${assTime(c.end)},T${i},,0,0,0,,{\\fad(150,150)}${words}`)

  return [
    '[Script Info]',
    '; Made by Wrenn',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    ''
  ].join('\n')
}
