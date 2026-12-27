// Checking what the page sent: every field, before anything touches the disk.

import { existsSync } from 'fs'
import { stat } from 'fs/promises'
import { basename, extname, isAbsolute, join } from 'path'

import type { CustomTemplate, JobRequest, MusicChoice, SiteBrand, SizeId } from '../../preload'
import { cleanReleaseInfo } from '../../shared/release'
import { checkVoice } from '../audio/voiceJob'
import { getCustomTemplate } from '../customTemplates'
import { SIZES } from '../library'
import { getSettings } from '../settings'
import { AUDIO_EXTS, MAX_ABOUT, MAX_EXTRA, MAX_SITE_URL, MAX_JOB_FILES, MAX_SHORT_TEXT } from '../../shared/limits'
import { isCustomTemplateId, rulesFor } from '../../shared/templates'
import { parseSubtitleSettings } from '../../shared/subtitles'
import { isNetworkPath } from '../edit/run'

import { VIDEO_EXTS } from './job'
import { templatesDir } from './folder'

// Limits for what the page may send us
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']

const FONT_EXTS = ['.woff2', '.woff', '.ttf', '.otf']

const LENGTHS = ['15', '30', '60']

const VIBES = ['playful', 'clean', 'bold', 'calm']

const ROLES = ['photo', 'recording', 'logo', 'font']

const MUSIC_CHOICES: MusicChoice[] = ['wrenn', 'own', 'elevenlabs', 'none']

const MAX_SONG_BYTES = 200 * 1024 * 1024

// "Talk + subtitles": the talking video or voice recording
const MAX_TALK_BYTES = 1024 * 1024 * 1024

// A checked request. For a "My own prompt" template it also carries the saved template.
export type CheckedRequest = JobRequest & { custom?: CustomTemplate }

// The request comes from the page, so we check every field before we touch the disk.
// Throws an Error with a plain message the screen can show.
export async function checkRequest(input: unknown): Promise<CheckedRequest> {
  const r = (input ?? {}) as Record<string, unknown>
  const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_SHORT_TEXT

  if (typeof r.templateId !== 'string' || !/^[a-z0-9-]+$/.test(r.templateId)) {
    throw new Error("That template doesn't exist.")
  }
  // A "My own prompt" template lives in custom-templates.json, a built-in one in its own folder
  let custom: CustomTemplate | undefined
  if (isCustomTemplateId(r.templateId)) {
    custom = await getCustomTemplate(r.templateId)
    if (!custom) throw new Error("That template doesn't exist anymore. Pick another one.")
  } else if (!existsSync(join(templatesDir(), r.templateId, 'template'))) {
    throw new Error("That template doesn't exist.")
  }
  if (!SIZES.includes(r.size as SizeId)) throw new Error('Pick a size for your video.')
  if (!LENGTHS.includes(r.length as string)) throw new Error('Pick a length for your video.')
  const rules = rulesFor(r.templateId)
  if (!rules.lengths.includes(r.length as JobRequest['length'])) throw new Error('Pick a length for your video.')
  if (!VIBES.includes(r.vibe as string)) throw new Error('Pick a vibe for your video.')
  if (!isText(r.brandName) || r.brandName.trim() === '') throw new Error('Add your brand name.')
  if (!isText(r.endingText)) throw new Error('The ending line is too long.')
  // Optional: older screens don't send it
  if (r.about !== undefined && (typeof r.about !== 'string' || r.about.length > MAX_ABOUT)) {
    throw new Error(`Keep "What does it do?" under ${MAX_ABOUT} letters.`)
  }
  // Optional, from Advanced
  if (r.extra !== undefined && (typeof r.extra !== 'string' || r.extra.length > MAX_EXTRA)) {
    throw new Error(`Keep the extra instructions under ${MAX_EXTRA} letters.`)
  }

  if (rules.needs === 'words' && (typeof r.about !== 'string' || r.about.trim() === '')) {
    throw new Error('Add the words for your video.')
  }

  if (!Array.isArray(r.files)) throw new Error('Add at least one screenshot or recording.')
  if (r.files.length > MAX_JOB_FILES) throw new Error(`That's a lot of files. Use ${MAX_JOB_FILES} or fewer.`)

  const files: JobRequest['files'] = []
  for (const f of r.files as Record<string, unknown>[]) {
    if (!f || typeof f.path !== 'string' || !isAbsolute(f.path) || !ROLES.includes(f.role as string)) {
      throw new Error("One of your files couldn't be read. Try adding it again.")
    }
    const name = basename(f.path)
    const ext = extname(f.path).toLowerCase()
    const allowed = f.role === 'recording' ? VIDEO_EXTS : f.role === 'font' ? FONT_EXTS : IMAGE_EXTS
    if (!allowed.includes(ext)) {
      const kind = f.role === 'recording' ? 'video' : f.role === 'font' ? 'font' : 'picture'
      throw new Error(`"${name}" isn't a ${kind} Wrenn can use.`)
    }
    const info = await stat(f.path).catch(() => null)
    if (!info || !info.isFile()) throw new Error(`Wrenn can't find "${name}" anymore. Try adding it again.`)
    files.push({ path: f.path, role: f.role as JobRequest['files'][number]['role'] })
  }
  if (files.filter((f) => f.role === 'logo').length > 1) throw new Error('Add just one logo.')
  // What counts as "enough files" depends on the template
  if (rules.needs === 'screens' && !files.some((f) => f.role === 'photo' || f.role === 'recording')) {
    throw new Error('Add at least one screenshot or recording.')
  }
  if (rules.needs === 'logo' && !files.some((f) => f.role === 'logo')) throw new Error('Add your logo.')

  // "Talk + subtitles": the talk is a video or a voice recording, and it's the voice of the video
  let talk: Pick<CheckedRequest, 'talkFile' | 'subtitles' | 'motion'> = {}
  if (rules.needs === 'talk') {
    const f = r.talkFile
    if (typeof f !== 'string' || !isAbsolute(f)) throw new Error('Add a video of you talking, or a voice recording.')
    if (isNetworkPath(f)) throw new Error(`Wrenn can't use "${basename(f)}" from a network folder. Copy it to this computer first.`)
    const name = basename(f)
    if (![...VIDEO_EXTS, ...AUDIO_EXTS].includes(extname(f).toLowerCase())) {
      throw new Error(`"${name}" isn't a video or recording Wrenn can use. Use an MP4, MOV, MP3, WAV or M4A file.`)
    }
    const info = await stat(f).catch(() => null)
    if (!info || !info.isFile()) throw new Error(`Wrenn can't find "${name}" anymore. Try adding it again.`)
    if (info.size > MAX_TALK_BYTES) throw new Error(`"${name}" is too big. Use a file under 1 GB.`)
    talk = { talkFile: f, subtitles: { ...parseSubtitleSettings(r.subtitles), on: true }, motion: r.motion === true }
  }

  // Music: Wrenn's own songs when the page doesn't say
  const music: MusicChoice = r.music === undefined ? 'wrenn' : (r.music as MusicChoice)
  if (!MUSIC_CHOICES.includes(music)) throw new Error('Pick where the music comes from.')

  let musicFile: string | undefined
  if (music === 'own') {
    const f = r.musicFile
    if (typeof f !== 'string' || !isAbsolute(f)) throw new Error("Your song couldn't be read. Try adding it again.")
    const name = basename(f)
    if (!AUDIO_EXTS.includes(extname(f).toLowerCase())) {
      throw new Error(`"${name}" isn't a song Wrenn can use. Use an MP3, WAV, M4A, AAC, OGG or FLAC file.`)
    }
    const info = await stat(f).catch(() => null)
    if (!info || !info.isFile()) throw new Error(`Wrenn can't find "${name}" anymore. Try adding it again.`)
    if (info.size > MAX_SONG_BYTES) throw new Error(`"${name}" is too big. Use a song under 200 MB.`)
    musicFile = f
  }

  if (music === 'elevenlabs' && !(await getSettings()).voiceoverKey) {
    throw new Error('Add your ElevenLabs key in Settings first, or pick another music option.')
  }

  // Optional, from "Grab from my site": only hex colors and plain font names get through
  let site: SiteBrand | undefined
  if (r.site !== undefined) {
    const s = (r.site ?? {}) as Record<string, unknown>
    const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, 8) : [])
    const colors = list(s.colors).filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
    const fonts = list(s.fonts).filter(
      (f): f is string => typeof f === 'string' && f.length <= 60 && /^[\w .-]+$/.test(f)
    )
    const url = typeof s.url === 'string' && s.url.length <= MAX_SITE_URL && /^https?:\/\//i.test(s.url) ? s.url : ''
    if (colors.length > 0 || fonts.length > 0) site = { url, colors, fonts }
  }

  // Voiceover: none, the user's own recording, or the AI voice (see audio/voiceJob.ts).
  // With a talk, the talk is the voice.
  const voice = rules.needs === 'talk' ? { voice: 'none' as const } : await checkVoice(r)

  return {
    templateId: r.templateId,
    size: r.size as SizeId,
    length: r.length as JobRequest['length'],
    vibe: r.vibe as JobRequest['vibe'],
    brandName: r.brandName.trim(),
    endingText: r.endingText.trim(),
    about: typeof r.about === 'string' ? r.about.trim() : '',
    extra: typeof r.extra === 'string' ? r.extra.trim() : '',
    files,
    music,
    musicFile,
    site,
    // Optional, from "GitHub release": short plain lines only (shared/release.ts)
    release: cleanReleaseInfo(r.release) ?? undefined,
    custom,
    ...voice,
    // Only with a voiceover to write down
    voiceSubtitles: r.voiceSubtitles === true && voice.voice !== 'none',
    ...talk
  }
}
