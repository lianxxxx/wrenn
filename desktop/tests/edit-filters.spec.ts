// Edit my video: the small pure pieces that read ffmpeg's text and build ffmpeg's command.
// No window. Only the last few (a talk video made playable) run ffmpeg, the rest are fast.

import { expect, test } from '@playwright/test'
import { execFileSync, spawnSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { keepSegments, nearestSize, parseHdr, parseProbe, parseSilences, parseVideoFormat, playsInChromium, totalLength } from '../src/main/edit/parse'
import { playableVideo, probeVideo, runFfmpeg } from '../src/main/edit/probe'
import { FFMPEG as FFMPEG_BIN } from './helpers'
import { buildEditArgs, buildTimelineArgs, LOOKS, lookFilter, reframeFilter, stillArgs } from '../src/main/edit/filters'

test.describe('reading ffmpeg', () => {
  test('length, size and sound of a video', () => {
    const log = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'a.mp4':
  Duration: 00:01:05.50, start: 0.000000, bitrate: 733 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 729 kb/s, 30 fps
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s`
    expect(parseProbe(log)).toEqual({ duration: 65.5, width: 1920, height: 1080, hasAudio: true })
  })

  test('a phone video filmed upright says it is turned, so width and height swap', () => {
    const log = `  Duration: 00:00:10.00, start: 0.000000, bitrate: 733 kb/s
  Stream #0:0: Video: hevc (Main), yuv420p(tv), 1920x1080, 30 fps
      Side data:
        displaymatrix: rotation of -90.00 degrees`
    expect(parseProbe(log)).toEqual({ duration: 10, width: 1080, height: 1920, hasAudio: false })
  })

  test('not a video gives null', () => {
    expect(parseProbe('a.txt: Invalid data found when processing input')).toBeNull()
    expect(parseProbe('  Duration: 00:00:03.00\n  Stream #0:0: Audio: mp3, 44100 Hz')).toBeNull()
  })

  test('HDR is spotted (iPhone HLG and HDR10), normal video is not', () => {
    const line = (color: string): string => `  Stream #0:0[0x1](und): Video: hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(${color}, progressive), 1920x1080, 30 fps`
    expect(parseHdr(line('tv, bt2020nc/bt2020/arib-std-b67'))).toBe('arib-std-b67')
    expect(parseHdr(line('tv, bt2020nc/bt2020/smpte2084'))).toBe('smpte2084')
    expect(parseHdr(line('tv, bt709'))).toBeUndefined()
  })

  test('silences, including one that runs to the end', () => {
    const log = `[silencedetect @ 0x1] silence_start: 1.5
[silencedetect @ 0x1] silence_end: 3.25 | silence_duration: 1.75
[silencedetect @ 0x1] silence_start: -0.01
[silencedetect @ 0x1] silence_end: 0.8 | silence_duration: 0.81
[silencedetect @ 0x1] silence_start: 9.2`
    expect(parseSilences(log, 10)).toEqual([
      { start: 0, end: 0.8 },
      { start: 1.5, end: 3.25 },
      { start: 9.2, end: 10 }
    ])
  })
})

test.describe('cut list', () => {
  test('keeps the talking with a little padding on each side', () => {
    const segments = keepSegments([{ start: 2, end: 4 }], 10)
    expect(segments).toEqual([
      { start: 0, end: 2.15 },
      { start: 3.85, end: 10 }
    ])
    expect(totalLength(segments)).toBeCloseTo(8.3, 5)
  })

  test('silence at the start and the end is cut too', () => {
    expect(keepSegments([{ start: 0, end: 1 }, { start: 8, end: 10 }], 10)).toEqual([{ start: 0.85, end: 8.15 }])
  })

  test('a silence too short to matter after padding is kept', () => {
    // 0.35 s of silence minus 0.3 s of padding leaves 0.05 s: not worth a cut
    expect(keepSegments([{ start: 5, end: 5.35 }], 10)).toEqual([{ start: 0, end: 10 }])
  })

  test('no silence, or only silence, keeps the whole video', () => {
    expect(keepSegments([], 10)).toEqual([{ start: 0, end: 10 }])
    expect(keepSegments([{ start: 0, end: 10 }], 10)).toEqual([{ start: 0, end: 10 }])
  })

  test('tiny bits of sound between long silences are dropped', () => {
    // A 0.1 s click between two silences is not talking
    const segments = keepSegments([{ start: 1, end: 4 }, { start: 4.1, end: 7 }], 10)
    expect(segments).toEqual([
      { start: 0, end: 1.15 },
      { start: 6.85, end: 10 }
    ])
  })

  test('the closest size for a video kept as it is', () => {
    expect(nearestSize(1080, 1920)).toBe('reels')
    expect(nearestSize(720, 1280)).toBe('reels')
    expect(nearestSize(1920, 1080)).toBe('youtube')
    expect(nearestSize(1000, 1000)).toBe('square')
    expect(nearestSize(1080, 1350)).toBe('feed')
    expect(nearestSize(1440, 1080)).toBe('youtube')
  })
})

test.describe('color looks and size', () => {
  test('None has no filter, every other look has one', () => {
    expect(lookFilter('none')).toBe('')
    expect(LOOKS.map((l) => l.id)).toEqual(['none', 'natural', 'warm', 'cool', 'punchy', 'film', 'bw'])
    for (const look of LOOKS.filter((l) => l.id !== 'none')) {
      expect(lookFilter(look.id)).toMatch(/^(eq|curves|colorbalance|hue)=/)
    }
  })

  test('reframe crops the middle, then scales to the size', () => {
    expect(reframeFilter('reels')).toBe(
      "crop='min(iw,ih*1080/1920)':'min(ih,iw*1920/1080)',scale=1080:1920,setsar=1"
    )
    expect(reframeFilter('youtube')).toContain('scale=1920:1080')
    // Kept as it is: only made even, which H.264 needs
    expect(reframeFilter('keep')).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1')
  })
})

// The value after a flag, like "-filter_complex"
function flag(args: string[], name: string): string {
  const i = args.indexOf(name)
  expect(i, `${name} is missing`).toBeGreaterThanOrEqual(0)
  return args[i + 1]
}

test.describe('the ffmpeg command', () => {
  const base = {
    input: 'in.mov',
    output: 'out.mp4.part',
    hasAudio: true,
    segments: null,
    duration: 10,
    cleanAudio: false,
    look: 'none' as const,
    size: 'keep' as const,
    keepOriginalSound: true
  }

  test('plain: picture in BT.709, sound in, progress on', () => {
    const args = buildEditArgs(base)
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[vout]')
    expect(graph).toContain('[aout]')
    expect(flag(args, '-colorspace')).toBe('bt709')
    expect(flag(args, '-color_primaries')).toBe('bt709')
    expect(flag(args, '-color_trc')).toBe('bt709')
    expect(flag(args, '-c:v')).toBe('libx264')
    expect(flag(args, '-f')).toBe('mp4')
    expect(flag(args, '-progress')).toBe('pipe:1')
    expect(args[args.length - 1]).toBe('out.mp4.part')
    expect(args.filter((a) => a === '-i')).toHaveLength(1)
  })

  test('cuts: each piece is trimmed and joined, picture and sound together', () => {
    const args = buildEditArgs({
      ...base,
      segments: [
        { start: 0, end: 2.15 },
        { start: 3.85, end: 10 }
      ],
      duration: 8.3
    })
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('[0:v]split=2[sv0][sv1]')
    expect(graph).toContain('[0:a]asplit=2[sa0][sa1]')
    expect(graph).toContain('[sv1]trim=start=3.850:end=10.000,setpts=PTS-STARTPTS[cv1]')
    expect(graph).toContain('[sa1]atrim=start=3.850:end=10.000,asetpts=PTS-STARTPTS[ca1]')
    expect(graph).toContain('[cv0][ca0][cv1][ca1]concat=n=2:v=1:a=1')
  })

  test('clean sound: hum, hiss and loudness filters on the voice', () => {
    const graph = flag(buildEditArgs({ ...base, cleanAudio: true }), '-filter_complex')
    expect(graph).toMatch(/highpass=f=\d+/)
    expect(graph).toContain('afftdn')
    expect(graph).toMatch(/loudnorm=I=-16/)
  })

  test('look and size go before the BT.709 step', () => {
    const graph = flag(buildEditArgs({ ...base, look: 'warm', size: 'square' }), '-filter_complex')
    const crop = graph.indexOf('crop=')
    const look = graph.indexOf(lookFilter('warm'))
    const bt709 = graph.indexOf('out_color_matrix=bt709')
    expect(crop).toBeGreaterThanOrEqual(0)
    expect(look).toBeGreaterThan(crop)
    expect(bt709).toBeGreaterThan(look)
  })

  test('music starts on its beat, loops, and dips under the voice', () => {
    const args = buildEditArgs({ ...base, music: { file: 'song.mp3', start: 0.42, tempo: 1.05 } })
    // The song is looped (-stream_loop before its -i)
    const songAt = args.indexOf('song.mp3')
    expect(args.slice(songAt - 3, songAt)).toEqual(['-stream_loop', '-1', '-i'])
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('atrim=start=0.420')
    expect(graph).toContain('atempo=1.05000')
    expect(graph).toContain('atrim=0:10.000')
    expect(graph).toContain('sidechaincompress')
  })

  test('music with no voice is not ducked', () => {
    const args = buildEditArgs({ ...base, hasAudio: false, music: { file: 'song.mp3', start: 0, tempo: 1 } })
    const graph = flag(args, '-filter_complex')
    expect(graph).not.toContain('sidechaincompress')
    expect(graph).toContain('[aout]')
  })

  test('voiceover is mixed in, and the video sound can be left out', () => {
    const withBoth = flag(buildEditArgs({ ...base, voiceover: 'vo.wav' }), '-filter_complex')
    expect(withBoth).toContain('[1:a]')
    expect(withBoth).toContain('[0:a]')
    expect(withBoth).toMatch(/amix=inputs=2/)

    const onlyVo = buildEditArgs({ ...base, voiceover: 'vo.wav', keepOriginalSound: false })
    const graph = flag(onlyVo, '-filter_complex')
    expect(graph).not.toContain('[0:a]')
    expect(graph).toContain('[1:a]')
  })

  test('voiceover and music: the music dips under the voiceover', () => {
    const args = buildEditArgs({
      ...base,
      keepOriginalSound: false,
      voiceover: 'vo.wav',
      music: { file: 'song.mp3', start: 0, tempo: 1 }
    })
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('[1:a]')
    expect(graph).toContain('[2:a]')
    expect(graph).toContain('sidechaincompress')
  })

  test('no sound at all: no audio map', () => {
    const args = buildEditArgs({ ...base, hasAudio: false })
    expect(args).not.toContain('[aout]')
    expect(flag(args, '-filter_complex')).not.toContain('[aout]')
  })

  test('look stills: one picture per look from one frame', () => {
    const files = LOOKS.map((l) => ({ id: l.id, file: `${l.id}.jpg` }))
    const args = stillArgs('in.mp4', 1.5, files)
    expect(flag(args, '-ss')).toBe('1.500')
    expect(flag(args, '-filter_complex')).toContain(`split=${LOOKS.length}`)
    for (const f of files) expect(args).toContain(f.file)
  })
})

test.describe('the ffmpeg command from the editor timeline', () => {
  const base = {
    input: 'in.mov',
    output: 'out.mp4.part',
    hasAudio: true,
    clips: [
      { start: 0, end: 2 },
      { start: 4, end: 6 }
    ],
    cleanAudio: false,
    look: 'none' as const,
    size: 'keep' as const,
    volume: { video: 1, voice: 1, sound: 0.5 },
    duck: true,
    voice: [],
    sound: []
  }
  const voiceClip = { file: 'voice.webm', kind: 'voice' as const, at: 1.5, start: 0.25, end: 2.25 }
  const song = { file: 'song.mp3', kind: 'music' as const, at: 0, start: 3, end: 7 }

  test('the pieces are cut and joined, and the video is as long as the pieces', () => {
    const args = buildTimelineArgs(base)
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('[0:v]split=2[sv0][sv1]')
    expect(graph).toContain('[sv1]trim=start=4.000:end=6.000,setpts=PTS-STARTPTS[cv1]')
    expect(graph).toContain('[cv0][ca0][cv1][ca1]concat=n=2:v=1:a=1')
    expect(graph).toContain('out_color_matrix=bt709')
    expect(flag(args, '-t')).toBe('4.000')
    expect(flag(args, '-colorspace')).toBe('bt709')
  })

  test('a voice clip is trimmed, turned up or down, and placed at its time', () => {
    const graph = flag(buildTimelineArgs({ ...base, voice: [voiceClip], volume: { video: 1, voice: 0.8, sound: 0.5 } }), '-filter_complex')
    expect(graph).toContain('[1:a]atrim=start=0.250:end=2.250,asetpts=PTS-STARTPTS,')
    expect(graph).toContain('volume=0.800,adelay=1500:all=1[vo0]')
    // Mixed with the video's own sound
    expect(graph).toContain('[orig][vo0]amix=inputs=2:duration=longest:normalize=0[all]')
  })

  test('music is placed, faded, and dips under the voice when ducking is on', () => {
    const args = buildTimelineArgs({ ...base, voice: [voiceClip], sound: [song] })
    expect(args.filter((a) => a === '-i')).toHaveLength(3)
    // No looping: the clip says exactly which part of the song plays
    expect(args).not.toContain('-stream_loop')
    const graph = flag(args, '-filter_complex')
    expect(graph).toContain('[2:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=start=3.000:end=7.000')
    expect(graph).toContain('afade=t=out')
    expect(graph).toContain('sidechaincompress')
    // Keyed by the voice clip only, not the video's own sound (same as the preview)
    expect(graph).toContain('[vo0]asplit=2[vmix][vkey0]')
  })

  test('ducking off: music and voice are only mixed', () => {
    const graph = flag(buildTimelineArgs({ ...base, duck: false, voice: [voiceClip], sound: [song] }), '-filter_complex')
    expect(graph).not.toContain('sidechaincompress')
    expect(graph).toContain('[orig][vo0][sx0]amix=inputs=3')
  })

  test('a split song only fades at its real start and end, not at the split', () => {
    const count = (graph: string, what: string): number => graph.split(what).length - 1
    const first = { ...song, end: 5 }
    const second = { ...song, at: 2, start: 5 }
    const joined = buildTimelineArgs({ ...base, sound: [first, second] }).join(' ')
    expect(count(joined, 'afade=t=in')).toBe(1)
    expect(count(joined, 'afade=t=out')).toBe(1)
    // Exactly the sound of the song that was never split, in any order
    const whole = buildTimelineArgs({ ...base, sound: [song] })
    expect(buildTimelineArgs({ ...base, sound: [second, first] })).toEqual(whole)
    // Moved apart: two separate bits of music, each with its own fades
    const apart = buildTimelineArgs({ ...base, sound: [first, { ...second, at: 2.5 }] }).join(' ')
    expect(count(apart, 'afade=t=in')).toBe(2)
    expect(count(apart, 'afade=t=out')).toBe(2)
  })

  test('a sound effect gets no long fade', () => {
    const graph = flag(buildTimelineArgs({ ...base, sound: [{ ...song, kind: 'sfx', start: 0, end: 0.5 }] }), '-filter_complex')
    expect(graph).not.toContain('afade=t=out')
  })

  test('video sound at 0 is left out', () => {
    const graph = flag(buildTimelineArgs({ ...base, volume: { video: 0, voice: 1, sound: 1 }, voice: [voiceClip] }), '-filter_complex')
    expect(graph).not.toContain('[0:a]')
    expect(graph).toContain('concat=n=2:v=1:a=0')
  })

  test('clips past the end are dropped, and one that runs over is cut at the end', () => {
    const graph = flag(
      buildTimelineArgs({ ...base, voice: [{ ...voiceClip, at: 9 }], sound: [{ ...song, at: 2, start: 0, end: 10 }] }),
      '-filter_complex'
    )
    expect(graph).not.toContain('voice.webm')
    // Starts at 2 s on a 4 s video: only 2 s of the song plays
    expect(graph).toContain('atrim=start=0.000:end=2.000')
    expect(graph).not.toContain('[vo0]')
  })

  test('no sound anywhere: no audio map', () => {
    const args = buildTimelineArgs({ ...base, hasAudio: false })
    expect(args).not.toContain('[aout]')
  })
})

// "Talk + subtitles": a talk video the capture window can't play is made into H.264 first
test.describe('a talk video the capture window can play', () => {
  let dir: string
  test.beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'wrenn-playable-'))))
  test.afterEach(() => rmSync(dir, { recursive: true, force: true }))

  test('the picture format is read from ffmpeg', () => {
    expect(parseVideoFormat('  Stream #0:0[0x1]: Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, bt709), 1920x1080')).toEqual({ codec: 'hevc', pixelFormat: 'yuv420p' })
    expect(playsInChromium({ codec: 'h264', pixelFormat: 'yuv420p' })).toBe(true)
    expect(playsInChromium({ codec: 'h264', pixelFormat: 'yuv420p10le' })).toBe(false)
    expect(playsInChromium({ codec: 'hevc', pixelFormat: 'yuv420p' })).toBe(false)
    expect(playsInChromium(null)).toBe(false)
  })

  test('an HEVC .mov (like an iPhone video) becomes an H.264 MP4 with BT.709 tags, sound kept', async () => {
    const mov = join(dir, 'IMG_0001.mov')
    execFileSync(FFMPEG_BIN, [
      '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x568:r=30:d=4', '-f', 'lavfi', '-i', 'sine=f=440:d=4',
      '-c:v', 'libx265', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-x265-params', 'log-level=error', '-c:a', 'aac', mov
    ])
    const out = join(dir, 'talk.mp4')
    expect(await playableVideo(mov, out, { maxSeconds: 2 })).toBe(out)
    const log = spawnSync(FFMPEG_BIN, ['-hide_banner', '-i', out], { encoding: 'utf8' }).stderr
    expect(log).toMatch(/Video: h264 .*yuv420p\(tv, bt709/)
    expect(log).toMatch(/Audio: aac/)
    // Only the part that can be in the video
    expect(parseProbe(log)!.duration).toBeLessThan(2.2)
  })

  // A grey and an orange square, saved as HDR the way a phone does. What comes out should be
  // the same grey and orange, not the flat ones you get by ignoring the HDR.
  for (const [hdr, levels] of [['arib-std-b67', 'tv'], ['smpte2084', 'tv'], ['arib-std-b67', 'pc']]) {
    test(`an HDR video (${hdr}, ${levels}) keeps its colors`, async () => {
      const mov = join(dir, 'hdr.mov')
      execFileSync(FFMPEG_BIN, [
        '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x808080:s=160x160:d=1:r=10', '-f', 'lavfi', '-i', 'color=c=0xC08060:s=160x160:d=1:r=10',
        '-filter_complex',
        '[0][1]hstack,format=yuv444p,scale=out_color_matrix=bt709:out_range=tv,' +
          `zscale=tin=bt709:pin=bt709:min=bt709:rin=tv:t=${hdr}:p=bt2020:m=bt2020nc:r=${levels}:npl=203,format=yuv420p10le`,
        '-c:v', 'libx265', '-x265-params', 'log-level=none', '-tag:v', 'hvc1',
        '-color_trc', hdr, '-color_primaries', 'bt2020', '-colorspace', 'bt2020nc', '-color_range', levels, mov
      ])
      const probe = await probeVideo(mov)
      expect(probe.hdr).toBe(hdr)

      // The middle of each square, read as BT.709 like phones do
      const colors = (file: string): number[] => [
        ...spawnSync(FFMPEG_BIN, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv,format=rgb24,scale=2:1:flags=area', '-f', 'rawvideo', '-']).stdout
      ]
      const near = (got: number[]): void => {
        expect(got).toHaveLength(6)
        ;[128, 128, 128, 192, 128, 96].forEach((want, i) => expect(Math.abs(got[i] - want), `${got}`).toBeLessThanOrEqual(8))
      }

      const saved = join(dir, 'saved.mp4')
      await runFfmpeg(buildTimelineArgs({
        input: mov, output: saved, hasAudio: false, clips: [{ start: 0, end: 1 }], cleanAudio: false, look: 'none', size: 'keep',
        volume: { video: 1, voice: 1, sound: 1 }, duck: false, voice: [], sound: [], hdr: probe.hdr
      }))
      near(colors(saved))
      near(colors(await playableVideo(mov, join(dir, 'talk.mp4'))))
    })
  }

  test('a screen recording with no length in the file is measured', async () => {
    // Written to a pipe, ffmpeg can't go back to fill in the length: the same file a browser makes
    const webm = join(dir, 'recording.webm')
    const made = spawnSync(FFMPEG_BIN, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=3:r=10', '-c:v', 'libvpx', '-f', 'webm', 'pipe:1'], { maxBuffer: 50_000_000 })
    writeFileSync(webm, made.stdout)
    expect(spawnSync(FFMPEG_BIN, ['-hide_banner', '-i', webm], { encoding: 'utf8' }).stderr).toContain('Duration: N/A')
    const probe = await probeVideo(webm)
    expect(probe.duration).toBeGreaterThan(2.8)
    expect(probe.duration).toBeLessThan(3.1)
    expect(probe.width).toBe(320)
  })

  // Full 4K at 60 fps took minutes to convert, and Wrenn's videos are 1920 px at 30 fps
  test('a big 60 fps video is made smaller and 30 fps, upright stays upright', async () => {
    const make = (name: string, size: string, rate: number, hdr: boolean): string => {
      const file = join(dir, name)
      execFileSync(FFMPEG_BIN, [
        '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}:d=0.5`, '-vf', `format=${hdr ? 'yuv420p10le' : 'yuv420p'}`,
        '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=none', '-tag:v', 'hvc1',
        ...(hdr ? ['-color_trc', 'arib-std-b67', '-color_primaries', 'bt2020', '-colorspace', 'bt2020nc', '-color_range', 'tv'] : []), file
      ])
      return file
    }
    const result = async (input: string): Promise<string> => {
      const log = spawnSync(FFMPEG_BIN, ['-hide_banner', '-i', await playableVideo(input, `${input}.mp4`)], { encoding: 'utf8' }).stderr
      return /(\d{3,}x\d{3,}).*?([\d.]+ fps)/.exec(log)!.slice(1).join(' ')
    }
    // Filmed with the camera (HDR): the size of Wrenn's own videos
    expect(await result(make('camera.mov', '2160x3840', 60, true))).toBe('1080x1920 30 fps')
    // A screen recording keeps more, so small text stays sharp when a scene zooms in
    expect(await result(make('big.mov', '3840x2160', 60, false))).toBe('2560x1440 30 fps')
    // Small and slow enough already: left alone (24 fps isn't filled up to 30)
    expect(await result(make('small.mov', '1180x2556', 24, false))).toBe('1180x2556 24 fps')
  })

  test('converting reports how far it is, and an odd size works', async () => {
    const mov = join(dir, 'odd.mov')
    execFileSync(FFMPEG_BIN, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=321x241:r=30:d=4', '-c:v', 'png', mov])
    const parts: number[] = []
    const out = await playableVideo(mov, join(dir, 'odd.mp4'), { onProgress: (part) => parts.push(part) })
    const probe = await probeVideo(out)
    expect([probe.width, probe.height]).toEqual([320, 240])
    expect(parts.length).toBeGreaterThan(0)
    expect(parts.at(-1)).toBeGreaterThan(0.9)
    expect(Math.max(...parts)).toBeLessThanOrEqual(1)
  })

  test('an H.264 video is used as it is', async () => {
    const mp4 = join(dir, 'ok.mp4')
    execFileSync(FFMPEG_BIN, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4])
    expect(await playableVideo(mp4, join(dir, 'talk.mp4'))).toBe(mp4)
    expect(existsSync(join(dir, 'talk.mp4'))).toBe(false)
  })
})
