// Subtitles: words into lines, lines into an .ass file, and the .ass burned into a video.
// Hand-made word timings, so no speech model runs here. The burn test runs the real ffmpeg.

import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { assColor, assFilter, assText, assTime, bottomMargin, filterPath, fontSize, isLight, lineRulesFor, subtitleBand, writeAss } from '../src/main/subtitles/ass'
import { burnArgs } from '../src/main/subtitles/burn'
import { buildTimelineArgs } from '../src/main/edit/filters'
import { buildLines, placeWords, type Word } from '../src/main/subtitles/lines'
import { brandColorOf, DEFAULT_SUBTITLES, parseSubtitleSettings } from '../src/shared/subtitles'
import { DESKTOP } from './helpers'

const FFMPEG: string = require('ffmpeg-static')

// "Hi, I'm Lian. Today I'll show you how Wrenn works. ... You pick a template and click make."
function said(text: string, from: number, gap = 0.05, each = 0.3): Word[] {
  let t = from
  return text.split(' ').map((w) => {
    const word = { text: w, start: t, end: t + each }
    t += each + gap
    return word
  })
}

test.describe('words into lines', () => {
  test('a sentence end and a comma start new lines', () => {
    const lines = buildLines(said("Hi, I'm Lian. Today I'll show you how Wrenn works.", 0))
    expect(lines.map((l) => l.text)).toEqual(["Hi, I'm Lian.", "Today I'll show you how", 'Wrenn works.'])
    // Never more than 6 words on a line
    for (const l of lines) expect(l.text.split(' ').length).toBeLessThanOrEqual(6)
  })

  test('a long run of words is cut into lines of at most 6 words', () => {
    const lines = buildLines(said('one two three four five six seven eight nine ten one two', 0))
    expect(lines.map((l) => l.text)).toEqual(['one two three four five six', 'seven eight nine ten one two'])
  })

  test('a pause starts a new line, even mid sentence', () => {
    const words = [...said('so here is', 0), ...said('the thing', 2)]
    expect(buildLines(words).map((l) => l.text)).toEqual(['so here is', 'the thing'])
  })

  test('a lone word with no pause joins the line before it', () => {
    // "okay" after a comma line would be alone: it joins
    const words = said('this is it, okay', 0)
    const lines = buildLines(words)
    expect(lines.map((l) => l.text)).toEqual(['this is it, okay'])
  })

  test('long words keep a line under 32 letters', () => {
    const lines = buildLines(said('internationalization accessibility documentation', 0))
    for (const l of lines) expect(l.text.length).toBeLessThanOrEqual(32)
    expect(lines.length).toBe(2)
  })

  test('lines stay up a little after the last word, but never overlap the next', () => {
    const words = [...said('first line here.', 0), ...said('second line here.', 1.2)]
    const lines = buildLines(words)
    expect(lines).toHaveLength(2)
    expect(lines[0].end).toBeGreaterThan(words[2].end)
    expect(lines[0].end).toBeLessThanOrEqual(lines[1].start)
  })

  test('empty and blank words are dropped, Whisper spaces trimmed', () => {
    const lines = buildLines([
      { text: ' Hello', start: 0, end: 0.4 },
      { text: ' ', start: 0.4, end: 0.5 },
      { text: ' there.', start: 0.5, end: 0.9 }
    ])
    expect(lines).toEqual([{ text: 'Hello there.', start: 0, end: 1.2 }])
  })

  test('no words, no lines', () => {
    expect(buildLines([])).toEqual([])
  })
})

test.describe('word times on the edited timeline', () => {
  test('words in cut parts are dropped, the rest move to where they play', () => {
    const words: Word[] = [
      { text: 'keep', start: 1, end: 1.5 },
      { text: 'cut', start: 3, end: 3.5 },
      { text: 'later', start: 6, end: 6.4 }
    ]
    // Plays 0-2 of the file, then 5-8 of the file from 2 seconds on
    const placed = placeWords(words, [
      { at: 0, start: 0, end: 2 },
      { at: 2, start: 5, end: 8 }
    ])
    expect(placed).toEqual([
      { text: 'keep', start: 1, end: 1.5 },
      { text: 'later', start: 3, end: 3.4 }
    ])
  })
})

test.describe('the .ass file', () => {
  test('times, colors and safe text', () => {
    expect(assTime(0)).toBe('0:00:00.00')
    expect(assTime(65.456)).toBe('0:01:05.46')
    expect(assTime(3725)).toBe('1:02:05.00')
    // #rrggbb to &HAABBGGRR
    expect(assColor('#219ebc')).toBe('&H00BC9E21')
    expect(assColor('#ffffff', 0x30)).toBe('&H30FFFFFF')
    expect(isLight('#ffffff')).toBe(true)
    expect(isLight('#ffd60a')).toBe(true)
    expect(isLight('#111111')).toBe(false)
    // Style codes and new lines can't sneak in
    expect(assText('a {\\b1} b\nc')).toBe('a (⧵b1) b c')
  })

  test('size is about 4.5% of the height, and low sits above the app buttons', () => {
    expect(fontSize(1920)).toBe(86)
    expect(fontSize(1080)).toBe(49)
    // Tall: 22% from the bottom. Wide: 10%. Middle: 38%.
    expect(bottomMargin(1080, 1920, 'low')).toBe(422)
    expect(bottomMargin(1920, 1080, 'low')).toBe(108)
    expect(bottomMargin(1080, 1920, 'middle')).toBe(730)
    // As many letters as fit on one row: about 18 on a tall video, 32 on a wide one
    expect(lineRulesFor(1080, 1920).maxChars).toBe(18)
    expect(lineRulesFor(1920, 1080).maxChars).toBe(32)
    // The band the template keeps free: two lines of text plus some air
    expect(subtitleBand(1080, 1920, 'low')).toEqual({ top: 1498 - 216 - 43, bottom: 1498 + 43 })
  })

  test('plain style: outline in the opposite shade, bottom middle, 10% side margins', () => {
    const ass = writeAss([{ text: 'Hello there', start: 0.5, end: 1.75 }], {
      width: 1080,
      height: 1920,
      style: 'plain',
      color: '#ffffff',
      position: 'low'
    })
    expect(ass).toContain('PlayResX: 1080')
    expect(ass).toContain('PlayResY: 1920')
    expect(ass).toContain('Style: Default,Figtree,86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,6,0,2,108,108,422,1')
    expect(ass).toContain('Dialogue: 0,0:00:00.50,0:00:01.75,Default,,0,0,0,,Hello there')
  })

  test('box style: a solid box (BorderStyle 3) in the opposite shade', () => {
    const ass = writeAss([{ text: 'Hi', start: 0, end: 1 }], { width: 1920, height: 1080, style: 'box', color: '#111111', position: 'middle' })
    expect(ass).toMatch(/Style: Default,Figtree,49,&H00111111,&H00111111,&H30FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,3,14,0,2,192,192,410,1/)
  })

  test('paths in the filter: the drive colon and backslashes are escaped', () => {
    expect(filterPath('C:\\Users\\Lian\\job\\subs.ass')).toBe('C\\\\:/Users/Lian/job/subs.ass')
    expect(assFilter('C:\\a\\s.ass', 'C:\\f')).toBe('ass=filename=C\\\\:/a/s.ass:fontsdir=C\\\\:/f')
  })
})

test.describe('subtitle options from the screen', () => {
  test('the brand color offered first is a real color, not the page white or text black', () => {
    expect(brandColorOf(['#ffffff', '#111111', '#219ebc', '#f77f00'])).toBe('#219ebc')
    expect(brandColorOf(['#ffffff', '#808080'])).toBeUndefined()
    expect(brandColorOf(undefined)).toBeUndefined()
  })

  test('off unless exactly on, odd values fall back', () => {
    expect(parseSubtitleSettings(undefined)).toEqual(DEFAULT_SUBTITLES)
    expect(parseSubtitleSettings({ on: 'yes', style: 'fancy', color: 'red', position: 'top' })).toEqual(DEFAULT_SUBTITLES)
    expect(parseSubtitleSettings({ on: true, style: 'box', color: '#FFD60A', position: 'middle' })).toEqual({
      on: true,
      style: 'box',
      color: '#ffd60a',
      position: 'middle'
    })
  })
})

test.describe('the editor export', () => {
  const base = {
    input: 'C:\\v\\in.mp4',
    output: 'out.mp4.part',
    hasAudio: true,
    clips: [{ start: 0, end: 4 }],
    cleanAudio: false,
    look: 'warm' as const,
    size: 'reels' as const,
    volume: { video: 1, voice: 1, sound: 1 },
    duck: true,
    voice: [],
    sound: []
  }

  test('subtitles go on after the size and look, before the color conversion', () => {
    const args = buildTimelineArgs({ ...base, subtitles: { assFile: 'C:\\t\\subtitles.ass', fontsDir: 'C:\\f' } })
    const graph = args[args.indexOf('-filter_complex') + 1]
    const picture = graph.split(';').find((p) => p.endsWith('[vout]')) as string
    expect(picture.indexOf('scale=1080:1920')).toBeLessThan(picture.indexOf('colorbalance'))
    expect(picture.indexOf('colorbalance')).toBeLessThan(picture.indexOf('ass=filename='))
    expect(picture.indexOf('ass=filename=')).toBeLessThan(picture.indexOf('out_color_matrix=bt709'))
  })

  test('no subtitles, no ass filter', () => {
    const args = buildTimelineArgs(base)
    expect(args.join(' ')).not.toContain('ass=')
  })
})

test.describe('burning into a video', () => {
  let dir: string
  test.beforeEach(() => {
    // A folder with a space and a quote-free name, like many Windows user folders
    dir = mkdtempSync(join(tmpdir(), 'wrenn subs '))
  })
  test.afterEach(() => rmSync(dir, { recursive: true, force: true }))

  // The average brightness of a strip of the frame at a time (0 to 255)
  function brightness(file: string, at: number, crop: string): number {
    const raw = execFileSync(FFMPEG, ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', `crop=${crop},format=gray`, '-f', 'rawvideo', 'pipe:1'])
    return raw.reduce((sum, v) => sum + v, 0) / raw.length
  }

  test('white words show in the low band while a line is on, and nowhere in the corners', () => {
    const input = join(dir, 'in.mp4')
    const output = join(dir, 'out.mp4')
    const assFile = join(dir, 'subs.ass')
    // A dark blue 1080x1920 video, 3 seconds, with a silent sound track
    execFileSync(FFMPEG, [
      '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x102030:s=1080x1920:r=30:d=3',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', input
    ])
    writeFileSync(
      assFile,
      writeAss([{ text: 'Tap. Render. Post.', start: 1, end: 2 }], { width: 1080, height: 1920, style: 'plain', color: '#ffffff', position: 'low' })
    )
    const burn = spawnSync(FFMPEG, burnArgs({ input, output, assFile, fontsDir: join(DESKTOP, 'resources', 'fonts') }))
    expect(burn.status).toBe(0)
    // Wrenn's own Figtree Bold is used, not a font from the computer
    expect(String(burn.stderr)).toMatch(/fontselect: \(Figtree, 700, 0\) -> Figtree-Bold/)

    // The band the line sits in: from 22% up from the bottom, one text row high
    const band = `1080:120:0:${1920 - 422 - 110}`
    const before = brightness(output, 0.5, band)
    const during = brightness(output, 1.5, band)
    expect(during).toBeGreaterThan(before + 8)
    // Corners stay empty while the line shows
    expect(Math.abs(brightness(output, 1.5, '150:150:0:1770') - brightness(output, 0.5, '150:150:0:1770'))).toBeLessThan(1)
    // The sound is kept
    const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', output])
    expect(String(probe.stderr)).toContain('Audio: aac')
  })
})

// The real speech model on a real spoken sample: Windows' own speech voice says a few lines,
// Whisper writes them down. Needs the model on disk already (no download in tests), so it only
// runs when WRENN_TEST_MODELS_DIR points at a folder that has it (see tests/README.md).
test.describe('speech to text', () => {
  const models = process.env.WRENN_TEST_MODELS_DIR
  test.skip(!models || process.platform !== 'win32', 'Set WRENN_TEST_MODELS_DIR to a folder with the speech model (Windows only)')
  test.setTimeout(120_000)
  // The model runs in its own thread, built by "npm test" into out/main
  test.beforeAll(() => (process.env.WRENN_TEST_TRANSCRIBE_WORKER = join(DESKTOP, 'out', 'main', 'transcribe-worker.js')))

  function speak(wav: string, say: string): void {
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('${say}'); $s.Dispose()`
    ])
  }

  test('Whisper hears the words, in order, with times', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wrenn-speech-'))
    try {
      const wav = join(dir, 'talk.wav')
      speak(wav, 'Today I will show you how it works. You pick a template, add your logo, and click make.')
      const { transcribe } = await import('../src/main/subtitles/transcribe')
      const heard = await transcribe(wav)
      expect(heard.language).toBe('en')
      const text = heard.words.map((w) => w.text.toLowerCase().replace(/[^a-z]/g, '')).join(' ')
      for (const word of ['today', 'template', 'logo', 'click']) expect(text).toContain(word)
      for (let i = 1; i < heard.words.length; i++) expect(heard.words[i].start).toBeGreaterThanOrEqual(heard.words[i - 1].start)
      expect(heard.words[heard.words.length - 1].end).toBeLessThanOrEqual(heard.duration + 0.5)
      // And they make sensible lines
      const lines = buildLines(heard.words)
      expect(lines.length).toBeGreaterThanOrEqual(3)
      for (const l of lines) expect(l.text.split(' ').length).toBeLessThanOrEqual(6)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('Cancel stops the writing down right away, and the window side never freezes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wrenn-speech-'))
    try {
      const wav = join(dir, 'talk.wav')
      speak(wav, 'Here is a longer talk so the model has plenty to do. We keep going for a while, one line after the other.')
      // About two minutes of talk: the same lines again and again
      const long = join(dir, 'long.wav')
      execFileSync(FFMPEG, ['-v', 'error', '-stream_loop', '20', '-i', wav, '-c', 'copy', long])
      const { transcribe } = await import('../src/main/subtitles/transcribe')

      // How long the main thread is ever stuck while the model works
      let worst = 0
      let last = Date.now()
      const ticker = setInterval(() => {
        worst = Math.max(worst, Date.now() - last)
        last = Date.now()
      }, 20)
      const stop = new AbortController()
      const started = transcribe(long, stop.signal)
      await new Promise((resolve) => setTimeout(resolve, 3000))
      const cancelledAt = Date.now()
      stop.abort()
      await expect(started).rejects.toThrow('Cancelled')
      const tookMs = Date.now() - cancelledAt
      clearInterval(ticker)
      expect(tookMs).toBeLessThan(500)
      expect(worst).toBeLessThan(300)

      // The next file works (a new thread starts)
      const heard = await transcribe(wav)
      expect(heard.words.map((w) => w.text.toLowerCase()).join(' ')).toContain('longer')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a file longer than 30 minutes is cut there, and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wrenn-speech-'))
    try {
      const long = join(dir, 'long.wav')
      // 30 minutes and 5 seconds of quiet (8 kHz, so the file stays small)
      execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', '1805', '-c:a', 'pcm_u8', long])
      const { transcribe, MAX_SECONDS } = await import('../src/main/subtitles/transcribe')
      const heard = await transcribe(long)
      expect(heard.cut).toBe(true)
      expect(heard.duration).toBe(MAX_SECONDS)
      const short = join(dir, 'short.wav')
      execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', '5', '-c:a', 'pcm_u8', short])
      expect((await transcribe(short)).cut).toBeUndefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
