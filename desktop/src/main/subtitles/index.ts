// Subtitles, start to end: words (transcribe.ts) -> short lines (lines.ts) -> an .ass file (ass.ts)
// -> burned into the video by ffmpeg (burn.ts). Both "Edit my video" and the "Talk + subtitles"
// template use these.

import { app } from 'electron'
import { existsSync } from 'fs'
import { writeFile } from 'fs/promises'
import { dirname, join } from 'path'

import type { SubtitleSettings } from '../../shared/subtitles'
import { runFfmpeg } from '../edit/probe'
import { lineRulesFor, writeAss } from './ass'
import { burnArgs } from './burn'
import { buildLines, type Word } from './lines'

export { ensureModel, modelReady, MODEL_MB } from './model'
export { transcribe, type Transcript } from './transcribe'
export { placeWords, type Word } from './lines'

/** Figtree Bold (TTF, from the Figtree project; license in resources/licenses) for the subtitles:
 *  resources/fonts, next to the app when packaged */
export function subtitleFontsDir(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'fonts')
  // Dev: desktop/resources/fonts, found from desktop/ or desktop/out/main
  let dir = app.getAppPath()
  for (let i = 0; i < 3; i++) {
    if (existsSync(join(dir, 'resources', 'fonts'))) return join(dir, 'resources', 'fonts')
    dir = dirname(dir)
  }
  return join(app.getAppPath(), 'resources', 'fonts')
}

/** Writes the .ass file for these words. Returns how many lines it has (0 = nothing was said). */
export async function writeSubtitleFile(
  file: string,
  words: Word[],
  look: Pick<SubtitleSettings, 'style' | 'color' | 'position'> & { width: number; height: number }
): Promise<number> {
  const lines = buildLines(words, lineRulesFor(look.width, look.height))
  await writeFile(file, writeAss(lines, look), 'utf8')
  return lines.length
}

/** Burns an .ass file into a video: input -> output (a new file), the sound is copied as is */
export async function burnSubtitles(o: { input: string; output: string; assFile: string; signal?: AbortSignal }): Promise<void> {
  await runFfmpeg(burnArgs({ ...o, fontsDir: subtitleFontsDir() }), { signal: o.signal })
}
