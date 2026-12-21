// Text on screen from the editor, written as an .ass file (the same format as the subtitles,
// burned in by ffmpeg's "ass" filter with Wrenn's own Figtree font). Pure, so tests can read it.
//
// Bigger than subtitles (a title, not a line of talk). Each text sits exactly where the user
// put it on the preview: its x and y are parts of the frame, so it lands in the same spot at
// every size. placeText (shared/timeline.ts) already kept it out of the corners.

import { TEXT_SCALE, type TextClip } from '../../shared/timeline'
import { assColor, assText, assTime, isLight, SUBTITLE_FONT } from '../subtitles/ass'

/** Text size: about 6.5% of the shorter side. Big enough to read on mute. */
export function textSize(width: number, height: number): number {
  return Math.round(Math.min(width, height) * 0.065)
}

/** The whole .ass file for the editor's text, sized for a video of width x height */
export function writeTextAss(clips: TextClip[], frame: { width: number; height: number }): string {
  const { width, height } = frame
  // Long text wraps inside this much room on each side
  const side = Math.round(width * 0.1)

  const styles = clips.map((c, i) => {
    const size = Math.round(textSize(width, height) * (TEXT_SCALE[c.size] ?? 1))
    const light = isLight(c.color)
    const box = c.style === 'box'
    const edge = box ? assColor(light ? '#111111' : '#ffffff', 0x30) : assColor(light ? '#000000' : '#ffffff')
    const outline = box ? Math.round(size * 0.28) : Math.max(2, Math.round(size * 0.07))
    const color = assColor(c.color)
    return `Style: T${i},${SUBTITLE_FONT},${size},${color},${color},${edge},&H00000000,-1,0,0,0,100,100,0,0,${box ? 3 : 1},${outline},0,5,${side},${side},0,1`
  })

  // \an5\pos: the middle of the text at its spot. A short fade in and out, so it doesn't pop.
  const events = clips
    .map((c, i) => ({ c, i, words: assText(c.text) }))
    .filter(({ c, words }) => c.end > c.at && words !== '')
    .map(({ c, i, words }) => {
      const x = Math.round(c.x * width)
      const y = Math.round(c.y * height)
      return `Dialogue: 0,${assTime(c.at)},${assTime(c.end)},T${i},,0,0,0,,{\\an5\\pos(${x},${y})\\fad(150,150)}${words}`
    })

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
