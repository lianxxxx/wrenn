// The ffmpeg command that burns an .ass file into a finished video. Plain function (no Electron,
// no ffmpeg run), so the tests can build it and run it with ffmpeg-static themselves.

import { BT709_TAGS, TO_BT709 } from '../render/colors'
import { assFilter } from './ass'

export type BurnCommand = {
  input: string
  output: string
  assFile: string
  fontsDir: string
}

/** ffmpeg arguments (without the program): the picture gets the subtitles, the sound is copied as is */
export function burnArgs(o: BurnCommand): string[] {
  return [
    '-y',
    '-hide_banner',
    '-nostats',
    '-i', o.input,
    '-vf', `${assFilter(o.assFile, o.fontsDir)},${TO_BT709}`,
    '-map', '0:v:0',
    '-map', '0:a?',
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    // Same limit as the render (render/render.ts)
    '-maxrate', '16M', '-bufsize', '32M',
    ...BT709_TAGS,
    '-c:a', 'copy',
    '-movflags', '+faststart',
    '-f', 'mp4',
    o.output
  ]
}
