// Voiceover on the template path, without the app window: reading scene/voice.json, placing the
// spoken clips, the ffmpeg commands (checked as text, then run for real on made-up sounds), and the
// ElevenLabs calls against a fake server on this computer. The real ElevenLabs is never called.

import { expect, test } from '@playwright/test'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { buildMixArgs, VOICE_CUT_FADE } from '../src/main/audio/mixGraph'
import { SPEECH_MODEL, speakLine, speakLines } from '../src/main/audio/speech'
import { aiVoiceSection, END_CLEAR, MAX_LINES, parseVoiceLines, placeClips, voiceTrackArgs } from '../src/main/audio/voice'
import { AI_VOICES, elevenLabsVoiceId } from '../src/shared/voices'
import { ffmpeg, makeTempDirs, removeTempDirs, type TestDirs } from './helpers'

const graphOf = (args: string[]): string => args[args.indexOf('-filter_complex') + 1]

test.describe('reading scene/voice.json', () => {
  test('keeps good lines, sorted, with tidy text', () => {
    const lines = parseVoiceLines(
      {
        lines: [
          { t: 6, text: 'Then it  sorts\nit for you.' },
          { t: 0.5, text: 'Money stuff is a mess.' }
        ]
      },
      15
    )
    expect(lines).toEqual([
      { t: 0.5, text: 'Money stuff is a mess.' },
      { t: 6, text: 'Then it sorts it for you.' }
    ])
  })

  test('a plain list works too', () => {
    expect(parseVoiceLines([{ t: 1, text: 'Hi.' }], 15)).toEqual([{ t: 1, text: 'Hi.' }])
  })

  test('skips broken lines, lines outside the video and lines in the last second', () => {
    const lines = parseVoiceLines(
      {
        lines: [
          { t: -1, text: 'before the start' },
          { t: 14.5, text: 'in the last second' },
          { t: 20, text: 'after the end' },
          { t: '2', text: 'time as text' },
          { t: Number.NaN, text: 'not a number' },
          { t: 3, text: '   ' },
          { t: 3, text: 42 },
          { t: 4, text: 'x'.repeat(301) },
          null,
          'just text',
          { t: 5, text: 'This one is fine.' }
        ]
      },
      15
    )
    expect(lines).toEqual([{ t: 5, text: 'This one is fine.' }])
    expect(15 - END_CLEAR).toBe(14)
  })

  test('broken or empty files give no lines', () => {
    expect(parseVoiceLines(null, 15)).toEqual([])
    expect(parseVoiceLines({}, 15)).toEqual([])
    expect(parseVoiceLines({ lines: 'nope' }, 15)).toEqual([])
    expect(parseVoiceLines('{"lines": []}', 15)).toEqual([])
  })

  test('too many lines or too much text are cut down, so credits are safe', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ t: i, text: 'Short line.' }))
    expect(parseVoiceLines({ lines: many }, 60)).toHaveLength(MAX_LINES)
    const long = Array.from({ length: 20 }, (_, i) => ({ t: i, text: 'y'.repeat(290) }))
    const kept = parseVoiceLines({ lines: long }, 60)
    expect(kept.length).toBeLessThan(20)
    expect(kept.reduce((n, l) => n + l.text.length, 0)).toBeLessThanOrEqual(2500)
  })

  test('the CLAUDE.md section asks for short spoken lines and nothing in the last second', () => {
    const text = aiVoiceSection()
    expect(text).toContain('scene/voice.json')
    expect(text).toContain('last second')
    expect(text).toContain("Don't read the on-screen text word for word")
    expect(text).not.toContain('\u2014')
  })
})

test.describe('placing the spoken clips', () => {
  test('each clip starts on its time when there is room', () => {
    const { placed, dropped } = placeClips(
      [
        { file: 'b.mp3', t: 5, length: 2 },
        { file: 'a.mp3', t: 1, length: 2 }
      ],
      15
    )
    expect(placed).toEqual([
      { file: 'a.mp3', start: 1 },
      { file: 'b.mp3', start: 5 }
    ])
    expect(dropped).toBe(0)
  })

  test('a long clip pushes the next one back, so they never talk over each other', () => {
    const { placed } = placeClips(
      [
        { file: 'a.mp3', t: 1, length: 4 },
        { file: 'b.mp3', t: 3, length: 2 }
      ],
      15
    )
    expect(placed[1].file).toBe('b.mp3')
    expect(placed[1].start).toBeCloseTo(5.2, 5)
  })

  test('clips that would run past the end or start in the last second are left out', () => {
    const { placed, dropped } = placeClips(
      [
        { file: 'a.mp3', t: 1, length: 2 },
        { file: 'b.mp3', t: 12, length: 3 },
        { file: 'c.mp3', t: 14.2, length: 0.3 },
        { file: 'd.mp3', t: 2, length: 0 }
      ],
      15
    )
    expect(placed.map((c) => c.file)).toEqual(['a.mp3'])
    expect(dropped).toBe(3)
  })
})

test.describe('the ffmpeg commands', () => {
  const sfx = new Map()

  test('voice track: each clip delayed to its time, joined, exactly as long as the video', () => {
    const args = voiceTrackArgs(
      [
        { file: 'a.mp3', start: 0.5 },
        { file: 'b.mp3', start: 4.25 }
      ],
      15,
      'ai.wav'
    )
    const graph = graphOf(args)
    expect(graph).toContain('[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=500:all=1[c0]')
    expect(graph).toContain('adelay=4250:all=1[c1]')
    expect(graph).toContain('[c0][c1]amix=inputs=2:duration=longest:normalize=0,apad,atrim=0:15.000[voice]')
    expect(args.at(-1)).toBe('ai.wav')
  })

  test('voice track with one clip needs no amix', () => {
    const graph = graphOf(voiceTrackArgs([{ file: 'a.mp3', start: 1 }], 10, 'ai.wav'))
    expect(graph).not.toContain('amix')
    expect(graph).toContain('[c0]apad,atrim=0:10.000[voice]')
  })

  test('music dips under the voice, and sits lower to start with', () => {
    const graph = graphOf(
      buildMixArgs({ videoFile: 'v.mp4', duration: 15, musicFile: 'm.mp3', voiceFile: 'vo.wav', voiceLength: 10, hits: [], sfx, outFile: 'o.mp4' })!
    )
    expect(graph).toContain('volume=0.45')
    expect(graph).toContain('[2:a]highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11')
    expect(graph).toContain('[voice]asplit=2[vmix][vkey0]')
    expect(graph).toContain('[music][vkey]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=500[ducked]')
    expect(graph).toContain('[ducked][vmix]amix=inputs=2')
    // Shorter than the video: no fade on the voice
    expect(graph).not.toContain('afade=t=out:st=14.500')
  })

  test('a voice longer than the video fades out at the cut', () => {
    const graph = graphOf(
      buildMixArgs({ videoFile: 'v.mp4', duration: 15, voiceFile: 'vo.wav', voiceLength: 20, hits: [], sfx, outFile: 'o.mp4' })!
    )
    expect(graph).toContain(`atrim=0:15.000,asetpts=PTS-STARTPTS,afade=t=out:st=${(15 - VOICE_CUT_FADE).toFixed(3)}:d=${VOICE_CUT_FADE}[voice]`)
    // No music: the voice goes straight to the end of the chain
    expect(graph).toContain('[voice]apad,atrim=0:15.000,alimiter')
  })

  test('voice, music and effects all go in one mix, effects quieter under the voice', () => {
    const effects = new Map([
      ['pop', [{ path: 'pop.wav', type: 'pop', hit: 0, length: 0.5 }]],
      ['impact', [{ path: 'impact.wav', type: 'impact', hit: 0, length: 1 }]]
    ])
    const args = buildMixArgs({
      videoFile: 'v.mp4',
      duration: 15,
      musicFile: 'm.mp3',
      voiceFile: 'vo.wav',
      hits: [{ t: 2, type: 'pop' }, { t: 4, type: 'impact' }],
      sfx: effects as never,
      outFile: 'o.mp4'
    })!
    const graph = graphOf(args)
    // Small sounds sit under the rest
    expect(graph).toContain('volume=0.120,adelay=2000:all=1[s0]')
    expect(graph).toContain('volume=0.400,adelay=4000:all=1[s1]')
    expect(graph).toContain('[ducked][vmix][sfx]amix=inputs=3')
  })

  test('nothing to add gives no command, and without a voice nothing changes', () => {
    expect(buildMixArgs({ videoFile: 'v.mp4', duration: 15, hits: [], sfx, outFile: 'o.mp4' })).toBeNull()
    const graph = graphOf(buildMixArgs({ videoFile: 'v.mp4', duration: 15, musicFile: 'm.mp3', hits: [], sfx, outFile: 'o.mp4' })!)
    expect(graph).toContain('volume=0.7')
    expect(graph).not.toContain('loudnorm')
  })
})

test.describe('mixing for real', () => {
  let dirs: TestDirs
  test.beforeEach(() => {
    dirs = makeTempDirs()
  })
  test.afterEach(() => {
    removeTempDirs(dirs)
  })

  // A silent test video
  function silentVideo(seconds: number): string {
    const file = join(dirs.root, 'video.mp4')
    ffmpeg(['-y', '-f', 'lavfi', '-i', `color=c=0x219ebc:s=320x320:d=${seconds}:r=30`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', file])
    return file
  }

  // A made-up "voice": a tone with a little noise, so loudnorm has something to work with
  function testVoice(name: string, seconds: number, freq = 300): string {
    const file = join(dirs.root, name)
    ffmpeg([
      '-y',
      '-f', 'lavfi', '-i', `sine=f=${freq}:d=${seconds}`,
      '-f', 'lavfi', '-i', `anoisesrc=d=${seconds}:c=pink:a=0.05`,
      '-filter_complex', '[0:a][1:a]amix=inputs=2', '-ar', '44100', file
    ])
    return file
  }

  function length(file: string, stream: 'v' | 'a'): number {
    const out = ffmpeg(['-i', file, '-map', `0:${stream}:0`, '-f', 'null', '-'])
    const times = [...out.matchAll(/time=(\d+):(\d+):([\d.]+)/g)]
    const [, h, m, s] = times[times.length - 1]
    return Number(h) * 3600 + Number(m) * 60 + Number(s)
  }

  function meanVolume(file: string, start: number, seconds: number): number {
    const out = ffmpeg(['-ss', String(start), '-t', String(seconds), '-i', file, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'])
    const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(out)
    return m![1] === '-inf' ? -Infinity : Number(m![1])
  }

  test('a voice longer than the video is cut to the video, with music under it', () => {
    test.slow()
    const video = silentVideo(4)
    const voice = testVoice('voice.wav', 7)
    const music = testVoice('music.wav', 2, 800)
    const out = join(dirs.root, 'out.mp4')
    ffmpeg(buildMixArgs({ videoFile: video, duration: 4, musicFile: music, voiceFile: voice, voiceLength: 7, hits: [], sfx: new Map(), outFile: out })!)

    expect(ffmpeg(['-i', out], true)).toMatch(/Stream #0:\d+.*: Audio:/)
    const picture = length(out, 'v')
    expect(Math.abs(length(out, 'a') - picture)).toBeLessThan(0.1)
    expect(meanVolume(out, 1, 1)).toBeGreaterThan(-40)
  })

  test('AI voice track: clips land on their times, quiet in between', () => {
    test.slow()
    const a = testVoice('line-1.wav', 1)
    const b = testVoice('line-2.wav', 1)
    const track = join(dirs.root, 'ai.wav')
    ffmpeg(voiceTrackArgs([{ file: a, start: 0.5 }, { file: b, start: 3 }], 5, track))
    expect(length(track, 'a')).toBeCloseTo(5, 1)
    expect(meanVolume(track, 0.6, 0.8)).toBeGreaterThan(-40)
    expect(meanVolume(track, 1.8, 0.8)).toBeLessThan(-80)
    expect(meanVolume(track, 3.1, 0.8)).toBeGreaterThan(-40)

    // Then mixed into a video like the own voiceover
    const video = silentVideo(5)
    const out = join(dirs.root, 'out.mp4')
    ffmpeg(buildMixArgs({ videoFile: video, duration: 5, voiceFile: track, voiceLength: 5, hits: [], sfx: new Map(), outFile: out })!)
    expect(Math.abs(length(out, 'a') - length(out, 'v'))).toBeLessThan(0.1)
  })
})

test.describe('ElevenLabs text to speech (fake server)', () => {
  let server: Server
  let base: string
  let dirs: TestDirs
  // What the fake server got, and what it answers next
  let requests: { url: string; key: string; body: Record<string, unknown> }[]
  let answer: { status: number; body: Buffer | string }

  test.beforeEach(async () => {
    dirs = makeTempDirs()
    requests = []
    answer = { status: 200, body: Buffer.alloc(2000, 7) }
    server = createServer((req, res) => {
      let text = ''
      req.on('data', (c) => (text += c))
      req.on('end', () => {
        requests.push({ url: req.url ?? '', key: String(req.headers['xi-api-key']), body: JSON.parse(text) })
        res.writeHead(answer.status, { 'Content-Type': answer.status === 200 ? 'audio/mpeg' : 'application/json' })
        res.end(answer.body)
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  test.afterEach(async () => {
    await new Promise((resolve) => server.close(resolve))
    removeTempDirs(dirs)
  })

  test('sends the line with the key, voice and model, and saves the MP3', async () => {
    const outFile = join(dirs.root, 'line.mp3')
    await speakLine({ apiKey: 'test-key', voiceId: elevenLabsVoiceId('george'), text: 'Hello there.', outFile, baseUrl: base })
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe(`/v1/text-to-speech/${AI_VOICES[1].elevenLabsId}?output_format=mp3_44100_128`)
    expect(requests[0].key).toBe('test-key')
    expect(requests[0].body).toEqual({ text: 'Hello there.', model_id: SPEECH_MODEL })
    expect(readFileSync(outFile).length).toBe(2000)
  })

  test('reads every line in order, with the lines around it for a smooth tone', async () => {
    const clips = await speakLines({
      apiKey: 'k',
      voiceId: 'v',
      lines: [
        { t: 0.5, text: 'One.' },
        { t: 3, text: 'Two.' },
        { t: 6, text: 'Three.' }
      ],
      outDir: dirs.root,
      baseUrl: base
    })
    expect(clips.map((c) => c.t)).toEqual([0.5, 3, 6])
    expect(clips.every((c) => existsSync(c.file))).toBe(true)
    expect(requests[1].body).toMatchObject({ text: 'Two.', previous_text: 'One.', next_text: 'Three.' })
    expect(requests[0].body).not.toHaveProperty('previous_text')
  })

  test('a wrong key, no credits or a dead server give a plain reason, never the key', async () => {
    const outFile = join(dirs.root, 'line.mp3')
    answer = { status: 401, body: JSON.stringify({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } }) }
    await expect(speakLine({ apiKey: 'secret-key', voiceId: 'v', text: 'Hi.', outFile, baseUrl: base })).rejects.toThrow(
      /^the key was not accepted: Invalid API key$/
    )
    answer = { status: 402, body: '{}' }
    await expect(speakLine({ apiKey: 'secret-key', voiceId: 'v', text: 'Hi.', outFile, baseUrl: base })).rejects.toThrow(
      /no credits left/
    )
    answer = { status: 200, body: 'tiny' }
    await expect(speakLine({ apiKey: 'k', voiceId: 'v', text: 'Hi.', outFile, baseUrl: base })).rejects.toThrow(/empty clip/)
    await expect(speakLine({ apiKey: '', voiceId: 'v', text: 'Hi.', outFile, baseUrl: base })).rejects.toThrow(/no ElevenLabs key/)
    await expect(
      speakLine({ apiKey: 'k', voiceId: 'v', text: 'Hi.', outFile, baseUrl: 'http://127.0.0.1:9' })
    ).rejects.toThrow(/no connection to ElevenLabs/)
    expect(existsSync(outFile)).toBe(false)
  })

  test('stops at the first line that fails', async () => {
    answer = { status: 429, body: '{}' }
    await expect(
      speakLines({ apiKey: 'k', voiceId: 'v', lines: [{ t: 0, text: 'A.' }, { t: 2, text: 'B.' }], outDir: dirs.root, baseUrl: base })
    ).rejects.toThrow(/too many requests/)
    expect(requests).toHaveLength(1)
  })

  test('cancel stops the call', async () => {
    const abort = new AbortController()
    abort.abort()
    await expect(
      speakLine({ apiKey: 'k', voiceId: 'v', text: 'Hi.', outFile: join(dirs.root, 'x.mp3'), signal: abort.signal, baseUrl: base })
    ).rejects.toThrow()
  })
})
