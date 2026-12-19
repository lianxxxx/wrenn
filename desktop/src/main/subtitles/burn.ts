// The ffmpeg command that burns an .ass file into a finished video. Plain function (no Electron,
// no ffmpeg run), so the tests can build it and run it with ffmpeg-static themselves.

import { assFilter } from './ass'

// Same as render.ts: convert with BT.709 and label it, so phones show the real colors
const BT709 = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'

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
    '-vf', `${assFilter(o.assFile, o.fontsDir)},${BT709}`,
    '-map', '0:v:0',
    '-map', '0:a?',
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    '-c:a', 'copy',
    '-movflags', '+faststart',
    '-f', 'mp4',
    o.output
  ]
}
