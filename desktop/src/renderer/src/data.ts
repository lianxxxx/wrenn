// Shared types and the fixed lists the screens use (sizes, templates, vibes).
// Types the main process also uses come from the preload (the contract), so both sides agree.
import type { EditLook, EditProbe, EditRequest, GrabbedFile, JobRequest, MusicChoice, PickedProject, ReleaseInfo, SiteBrand, SiteGrab, SizeId, VideoInfo, VoiceChoice } from '../../preload'
import { AUDIO_EXTS } from '../../shared/limits'
import { DEFAULT_SUBTITLES, type SubtitleSettings } from '../../shared/subtitles'
import { textClipFrom, type AudioClip, type TextClip, type Timeline } from '../../shared/timeline'
import { rulesFor } from '../../shared/templates'
import { AI_VOICES, DEFAULT_AI_VOICE, type AiVoiceId } from '../../shared/voices'

export type { CustomTemplate, EditEvent, EditLook, EditProbe, EditRequest, EditSounds, GrabbedFile, IdeaChoice, JobEvent, JobPicture, JobRequest, MusicChoice, NewCustomTemplate, PickedProject, ReleaseInfo, Settings, VoiceChoice, SiteBrand, SiteGrab, SizeId, VideoInfo } from '../../preload'

// Where finished videos go. The Mac's videos folder is called Movies.
export const onMac = navigator.userAgent.includes('Mac')
export const DEFAULT_FOLDER = onMac ? 'Movies/Wrenn' : 'Videos\\Wrenn'

export type Size = {
  id: SizeId
  name: string
  ratio: string
  width: number
  height: number
  hint: string
}

export const sizes: Size[] = [
  { id: 'reels', name: 'Reels', ratio: '9:16', width: 1080, height: 1920, hint: 'TikTok, Reels, Stories' },
  { id: 'feed', name: 'Feed', ratio: '4:5', width: 1080, height: 1350, hint: 'Facebook and Instagram feed' },
  { id: 'square', name: 'Square', ratio: '1:1', width: 1080, height: 1080, hint: 'Any feed' },
  { id: 'youtube', name: 'YouTube', ratio: '16:9', width: 1920, height: 1080, hint: 'YouTube and websites' }
]

export function getSize(id: SizeId): Size {
  return sizes.find((s) => s.id === id) ?? sizes[0]
}

export type Template = {
  id: string
  name: string
  description: string
  available: boolean
  color: string
  // The creator whose video inspired it, shown on the card. Wrenn's prompts are its own.
  credit?: string
}

export const templates: Template[] = [
  {
    id: 'feature-walkthrough',
    name: 'Feature walkthrough',
    description: 'Show what your app does, one screen at a time.',
    available: true,
    color: 'bg-sky'
  },
  {
    id: 'logo-reveal',
    name: 'Logo reveal',
    description: 'Your logo builds itself, piece by piece.',
    available: true,
    color: 'bg-lemon',
    credit: '@tdinh_me'
  },
  {
    id: 'kinetic-typography',
    name: 'Moving words',
    description: 'Your own words, big and on the beat.',
    available: true,
    color: 'bg-lime',
    credit: '@finnardley'
  },
  {
    id: 'product-launch',
    name: 'Product launch',
    description: 'A loud, quick hello for something new.',
    available: true,
    color: 'bg-orange',
    credit: '@twoclipping'
  },
  {
    id: 'product-explainer',
    name: 'Explainer',
    description: 'How your app works, step by step.',
    available: true,
    color: 'bg-lemon',
    credit: '@finnardley'
  },
  {
    id: 'showreel',
    name: 'Showreel',
    description: 'Fast cuts of all your screens, on the beat.',
    available: true,
    color: 'bg-sky',
    credit: '@stephanlivera'
  },
  {
    id: 'talk-subtitles',
    name: 'Talk + subtitles',
    description: 'You talk, Wrenn adds subtitles and clean scenes.',
    available: true,
    color: 'bg-lime'
  }
]

export type LengthId = '15' | '30' | '60'

export const lengths: { id: LengthId; name: string }[] = [
  { id: '15', name: '15 sec' },
  { id: '30', name: '30 sec' },
  { id: '60', name: '1 min' }
]

export type VibeId = 'playful' | 'clean' | 'bold' | 'calm'

export const vibes: { id: VibeId; name: string; hint: string }[] = [
  { id: 'playful', name: 'Playful', hint: 'Bouncy and bright' },
  { id: 'clean', name: 'Clean', hint: 'Simple and smooth' },
  { id: 'bold', name: 'Bold', hint: 'Big text, fast cuts' },
  { id: 'calm', name: 'Calm', hint: 'Slow and soft' }
]

// Where the music comes from. Wrenn's own songs are the default.
export const musicChoices: { id: MusicChoice; name: string; hint: string }[] = [
  { id: 'wrenn', name: "Wrenn's music", hint: 'Free songs for your vibe' },
  { id: 'own', name: 'Your own song', hint: 'A song on your computer' },
  // Non-techy users may not know ElevenLabs, so the name says what they get
  { id: 'elevenlabs', name: 'A new song', hint: 'Made by ElevenLabs' },
  { id: 'none', name: 'No music', hint: 'Just sound effects' }
]

// The voiceover. No voice is the default.
export const voiceChoices: { id: VoiceChoice; name: string; hint: string }[] = [
  { id: 'none', name: 'No voice', hint: 'Music & sound only' },
  { id: 'own', name: 'Your own voice', hint: 'Upload it or record it now' },
  // Non-techy users may not know ElevenLabs, so the name says what they get
  { id: 'ai', name: 'AI voice', hint: 'Script and voice made for you' }
]

// The AI voices to pick from (ids and names live in shared/voices.ts)
export const aiVoiceChoices: { id: AiVoiceId; name: string; hint: string }[] = AI_VOICES.map(({ id, name, hint }) => ({
  id,
  name,
  hint
}))

// Song files Wrenn can mix in (used as a file input accept string: ".mp3,.wav,...")
export const songTypes = AUDIO_EXTS.join(',')

// Everything picked on the template path. Kept in App, so Back keeps your answers.
export type TemplateDraft = {
  templateId: string
  size: SizeId
  length: LengthId
  vibe: VibeId
  photos: File[]
  recordings: File[]
  logo: File[]
  fonts: File[]
  brandName: string
  cta: string
  // "What does it do?": one or two sentences
  about: string
  // "Extra instructions" under Advanced. Optional, empty for most people.
  extra: string
  music: MusicChoice
  // Only used when music is "own": one song file
  musicFile: File[]
  voice: VoiceChoice
  // Only used when voice is "own": one recording
  voiceFile: File[]
  // With a voiceover: show what it says as subtitles (on to start with, most people watch on mute)
  voiceSubtitles: boolean
  // Only used when voice is "ai"
  aiVoice: AiVoiceId
  // The address typed in "Grab from my site", and the colors and fonts it found
  siteUrl: string
  site?: SiteBrand
  // The link typed in "GitHub release", and the version and changes it found
  releaseUrl: string
  release?: ReleaseInfo
  // "Your project folder", and what Wrenn would copy from it
  project?: PickedProject
  // "Talk + subtitles" only: one video of the user talking, or one voice recording,
  // how the subtitles look, and "Add a little motion"
  talkFile: File[]
  subtitles: SubtitleSettings
  motion: boolean
  // "Make it for me": what the user chose or typed themselves. A new guess never touches these.
  own: Partial<Pick<TemplateDraft, 'templateId' | 'size' | 'length' | 'vibe' | 'brandName'>>
  // "Make it for me": the link Wrenn already looked at
  lookedAt?: string
}

export const emptyTemplateDraft: TemplateDraft = {
  templateId: 'feature-walkthrough',
  size: 'reels',
  length: '30',
  vibe: 'playful',
  photos: [],
  recordings: [],
  logo: [],
  fonts: [],
  brandName: '',
  cta: '',
  about: '',
  extra: '',
  music: 'wrenn',
  musicFile: [],
  voice: 'none',
  voiceFile: [],
  voiceSubtitles: true,
  aiVoice: DEFAULT_AI_VOICE,
  siteUrl: '',
  releaseUrl: '',
  talkFile: [],
  subtitles: { ...DEFAULT_SUBTITLES, on: true },
  motion: false,
  own: {}
}

// The talk for startJob ("Talk + subtitles" only)
export function draftTalk(draft: TemplateDraft): Pick<JobRequest, 'talkFile' | 'subtitles' | 'motion'> {
  const talk = draft.talkFile[0]
  if (rulesFor(draft.templateId).needs !== 'talk' || !talk) return {}
  return { talkFile: window.api.getPathForFile(talk), subtitles: draft.subtitles, motion: draft.motion }
}

// A sound clip in the editor: the clip, plus an address the preview can play
// (a blob: address for files from this computer, wrenn-media:// for Wrenn's own sounds)
export type EditorClip = AudioClip & { url: string }

// The editor's timeline (see shared/timeline.ts), with playable sound clips
export type EditorTimeline = Omit<Timeline, 'voice' | 'sound'> & { voice: EditorClip[]; sound: EditorClip[] }

// The editor's side panel tabs
export type EditorTab = 'voice' | 'music' | 'text' | 'subtitles' | 'more'

// Everything picked on the edit path: the video, then what the user does in the editor
export type EditDraft = {
  // What the upload box shows. After the app reopens, it's a stand-in File with only the name.
  video: File[]
  // The video's real path on the disk ('' until one is picked)
  videoPath: string
  // Where the preview plays it from. '' means: from the picked File (a blob: address).
  videoUrl: string
  // What Wrenn read from the video (length, size, a still for each look). Missing until it's read.
  probe?: EditProbe
  // Made when the video is read: the whole video as one piece, no sounds yet
  timeline: EditorTimeline | null
  cleanAudio: boolean
  look: EditLook
  // 'all': saved once in each of the 4 sizes
  size: SizeId | 'keep' | 'all'
  // Burned in when the video is saved (off to start with)
  subtitles: SubtitleSettings
  // Where the user was in the editor: the open tab and the playhead
  view: { tab: EditorTab; time: number }
}

export const emptyEditDraft: EditDraft = {
  video: [],
  videoPath: '',
  videoUrl: '',
  timeline: null,
  cleanAudio: true,
  look: 'none',
  size: 'keep',
  subtitles: DEFAULT_SUBTITLES,
  view: { tab: 'voice', time: 0 }
}

// True once the user changed something in the editor (so replacing this edit would lose work)
export function hasEdits(draft: EditDraft): boolean {
  const { timeline: t, probe } = draft
  if (!t || !probe) return false
  const whole = t.video.length === 1 && t.video[0].start === 0 && t.video[0].end === probe.duration
  return (
    !whole ||
    t.voice.length + t.sound.length + (t.text ?? []).length > 0 ||
    draft.look !== 'none' ||
    draft.size !== 'keep' ||
    draft.subtitles.on ||
    !draft.cleanAudio
  )
}

// Plays a file of the saved edit (the main process serves only the edit's own files)
export function draftFileUrl(path: string): string {
  return `wrenn-media://file/${encodeURIComponent(path)}`
}

// The edit as it's saved to edit-draft.json: no File and no blob: addresses (they die with the page)
export function savedEditDraft(draft: EditDraft): unknown {
  const keepUrl = (c: EditorClip): EditorClip => (c.url.startsWith('wrenn-media://sound/') ? c : { ...c, url: '' })
  const t = draft.timeline
  return {
    videoPath: draft.videoPath,
    videoName: draft.video[0]?.name ?? '',
    probe: draft.probe,
    timeline: t ? { ...t, voice: t.voice.map(keepUrl), sound: t.sound.map(keepUrl) } : null,
    cleanAudio: draft.cleanAudio,
    look: draft.look,
    size: draft.size,
    subtitles: draft.subtitles,
    view: draft.view
  }
}

// A piece or sound with a real start and end
function hasTimes(clip: { start: number; end: number } | null): boolean {
  return !!clip && Number.isFinite(clip.start) && Number.isFinite(clip.end)
}

// The saved edit back as a draft, or null if it doesn't look right. Its files play from wrenn-media://file/.
export function restoreEditDraft(saved: unknown): EditDraft | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Partial<EditDraft> & { videoName?: string }
  if (typeof s.videoPath !== 'string' || !s.videoPath || !s.probe || !s.timeline) return null
  const { video: pieces, voice, sound, volume } = s.timeline
  if (!Array.isArray(pieces) || !Array.isArray(voice) || !Array.isArray(sound) || !Array.isArray(s.probe.looks)) return null
  if (pieces.length === 0 || !pieces.every(hasTimes) || ![...voice, ...sound].every((c) => hasTimes(c) && Number.isFinite(c.at))) return null
  const playable = (c: EditorClip): EditorClip => ({ ...c, url: c.url || draftFileUrl(c.file) })
  const name = s.videoName || s.videoPath.split(/[\\/]/).pop() || 'video.mp4'
  return {
    ...emptyEditDraft,
    ...s,
    video: [new File([], name)],
    videoUrl: draftFileUrl(s.videoPath),
    subtitles: { ...DEFAULT_SUBTITLES, ...s.subtitles },
    timeline: {
      ...s.timeline,
      volume: { ...startVolume, ...volume },
      voice: s.timeline.voice.map(playable),
      sound: s.timeline.sound.map(playable),
      // Older edits put text at the top, middle or bottom: those get an x and y now
      text: (Array.isArray(s.timeline.text) ? (s.timeline.text as unknown[]) : []).map(textClipFrom).filter((c): c is TextClip => c !== null)
    },
    view: { ...emptyEditDraft.view, ...s.view }
  }
}

// The volume each track starts at. Music sits under the talking.
export const startVolume = { video: 1, voice: 1, sound: 0.6 }

// A fresh timeline for a video: the whole thing as one piece
export function newTimeline(duration: number): EditorTimeline {
  return { video: [{ id: newId(), start: 0, end: duration }], voice: [], sound: [], volume: { ...startVolume }, duck: true, text: [] }
}

// Short ids for clips (only need to be different from each other)
export function newId(): string {
  return Math.random().toString(36).slice(2, 10)
}

// Video files the edit path takes (as a file input accept string)
export const editVideoTypes = '.mp4,.mov,.webm,.m4v'

// The one-tap color looks. Same ids as main/edit/filters.ts.
export const editLooks: { id: EditLook; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'natural', name: 'Natural' },
  { id: 'warm', name: 'Warm' },
  { id: 'cool', name: 'Cool' },
  { id: 'punchy', name: 'Punchy' },
  { id: 'film', name: 'Film' },
  { id: 'bw', name: 'B&W' }
]

// What the editor sends to the main process: the timeline without the preview addresses
export function editRequest(draft: EditDraft): EditRequest {
  const strip = ({ url: _url, ...clip }: EditorClip): AudioClip => clip
  const t = draft.timeline
  return {
    video: draft.videoPath,
    // The editor has its own cuts and sounds, so Wrenn's automatic picks are off
    cutPauses: false,
    cleanAudio: draft.cleanAudio,
    music: 'none',
    vibe: 'calm',
    keepOriginalSound: true,
    look: draft.look,
    // All 4 sizes: the main process saves each one (the size here is only a placeholder)
    size: draft.size === 'all' ? 'reels' : draft.size,
    ...(draft.size === 'all' ? { allSizes: true } : {}),
    // Empty text can't be saved, so it's left out
    timeline: t ? { ...t, voice: t.voice.map(strip), sound: t.sound.map(strip), text: (t.text ?? []).filter((c) => c.text.trim()) } : undefined,
    subtitles: draft.subtitles
  }
}

// Files from "Grab from my site" aren't picked from the disk, so the browser doesn't know
// their path. We remember it here, next to the File the screen shows.
const grabbedPaths = new WeakMap<File, string>()

// Turns a file "Grab from my site" saved into a File the upload boxes can show
export function fileFromGrab(grabbed: GrabbedFile): File {
  const file = new File([grabbed.data as Uint8Array<ArrayBuffer>], grabbed.name, { type: grabbed.type })
  grabbedPaths.set(file, grabbed.path)
  return file
}

// True for files that came from "Grab from my site"
export function isGrabbed(file: File): boolean {
  return grabbedPaths.has(file)
}

// Puts what "Grab from my site" found into the draft. A new grab replaces the files from
// the last one, but never the user's own uploads (their own logo stays too).
// Screenshots only go in when the template has a screenshots box.
export function applyGrab(draft: TemplateDraft, grab: SiteGrab): TemplateDraft {
  const own = (files: File[]) => files.filter((f) => !isGrabbed(f))
  const photos =
    rulesFor(draft.templateId).needs === 'screens'
      ? [...own(draft.photos), ...grab.photos.map(fileFromGrab)]
      : draft.photos
  const keepOwnLogo = draft.logo.length > 0 && !isGrabbed(draft.logo[0])
  const logo = keepOwnLogo ? draft.logo : grab.logo ? [fileFromGrab(grab.logo)] : own(draft.logo)
  const fonts = [...own(draft.fonts), ...grab.fonts.map(fileFromGrab)]
  const found = grab.colors.length > 0 || grab.fontFamilies.length > 0
  return {
    ...draft,
    photos,
    logo,
    fonts,
    site: found ? { url: grab.url, colors: grab.colors, fonts: grab.fontFamilies } : undefined
  }
}

// The link changed: what came from the old site goes
export function withoutGrab(draft: TemplateDraft): TemplateDraft {
  const own = (files: File[]) => files.filter((f) => !isGrabbed(f))
  return { ...draft, photos: own(draft.photos), logo: own(draft.logo), fonts: own(draft.fonts), site: undefined, lookedAt: undefined }
}

// Puts the video "Record a demo" made into the recordings. A new demo replaces the last one,
// never the user's own recordings.
export function applyDemo(draft: TemplateDraft, demo: GrabbedFile): TemplateDraft {
  return { ...draft, recordings: [...draft.recordings.filter((f) => !isGrabbed(f)), fileFromGrab(demo)] }
}

// Only some templates have the photos and recordings boxes. Files added for another template
// stay in the draft, but don't go along: the user can't see them on this one.
function shownFiles(draft: TemplateDraft): { photos: File[]; recordings: File[] } {
  const { needs } = rulesFor(draft.templateId)
  return {
    photos: needs === 'screens' || needs === 'talk' ? draft.photos : [],
    recordings: needs === 'screens' ? draft.recordings : []
  }
}

// The picked files as real paths on disk, each with its role, for startJob
export function draftFiles(draft: TemplateDraft): JobRequest['files'] {
  const toPaths = (files: File[], role: JobRequest['files'][number]['role']) =>
    files.map((file) => ({ path: grabbedPaths.get(file) ?? window.api.getPathForFile(file), role }))
  const { photos, recordings } = shownFiles(draft)
  return [
    ...toPaths(photos, 'photo'),
    ...toPaths(recordings, 'recording'),
    ...toPaths(draft.logo, 'logo'),
    ...toPaths(draft.fonts, 'font')
  ]
}

// How many files the draft sends (the same ones as draftFiles). The main process takes
// MAX_JOB_FILES at most (shared/limits.ts).
export function countDraftFiles(draft: TemplateDraft): number {
  const { photos, recordings } = shownFiles(draft)
  return photos.length + recordings.length + draft.logo.length + draft.fonts.length
}

// Could this be a website address? The main process checks it for real when it opens the page.
// This catches typos early: "my app" and "trackr" can't work, "trackr.app" can.
export function looksLikeSite(text: string): boolean {
  const link = text.trim()
  if (!link || /\s/.test(link)) return false
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link : `https://${link}`)
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.')
  } catch {
    return false
  }
}

// The music choice for startJob. The song's real path only goes along with "Your own song".
export function draftMusic(draft: TemplateDraft): Pick<JobRequest, 'music' | 'musicFile'> {
  const song = draft.musicFile[0]
  if (draft.music === 'own' && song) return { music: 'own', musicFile: window.api.getPathForFile(song) }
  return { music: draft.music }
}

// Where each recording made in Wrenn was saved. A picked file knows its own path, but a
// recording's File is made from memory, so its path is kept here.
const recordingPaths = new WeakMap<File, string>()

// Saves a microphone recording and gives it back as a File, like one the user picked
export async function keepRecording(blob: Blob, name: string): Promise<File> {
  const path = await window.api.saveRecording(new Uint8Array(await blob.arrayBuffer()))
  const file = new File([blob], name, { type: blob.type })
  recordingPaths.set(file, path)
  return file
}

// The voice choice for startJob. The recording's real path only goes along with "Your own voice".
export function draftVoice(draft: TemplateDraft): Pick<JobRequest, 'voice' | 'voiceFile' | 'aiVoice' | 'voiceSubtitles'> {
  const recording = draft.voiceFile[0]
  const voiceSubtitles = draft.voiceSubtitles
  if (draft.voice === 'own' && recording) return { voice: 'own', voiceFile: recordingPaths.get(recording) ?? window.api.getPathForFile(recording), voiceSubtitles }
  if (draft.voice === 'ai') return { voice: 'ai', aiVoice: draft.aiVoice, voiceSubtitles }
  return { voice: 'none' }
}

// The folder a file sits in (everything before the last slash)
export function folderOf(filePath: string): string {
  const cut = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'))
  return cut > 0 ? filePath.slice(0, cut) : filePath
}

// A friendly name for a video, like "Trackr, Nov 6". Older videos have no brand name: "Video, Nov 6".
// The file name stays in "Saved to".
export function videoTitle(video: VideoInfo): string {
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(video.createdAt))
  const version = video.job && video.job.version > 1 ? ` (version ${video.job.version})` : ''
  return `${video.title || 'Video'}${version}, ${day}`
}

// Electron wraps errors from the main process like "Error invoking remote method 'start-job': Error: ...".
// Keep only the plain message at the end.
export function cleanError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^Error:\s*/, '')
}
