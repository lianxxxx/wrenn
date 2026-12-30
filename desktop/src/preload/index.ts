import { contextBridge, ipcRenderer, webUtils } from 'electron'

import type { AiId, FreeModel, FreeProvider, FreeRequestsLeft } from '../shared/models'
import type { SubtitleSettings } from '../shared/subtitles'
import type { Timeline } from '../shared/timeline'
import type { AiVoiceId } from '../shared/voices'
import type { PostCaption } from '../shared/caption'
import type { FixInfo, FixRequest } from '../shared/fixes'
import type { ReleaseInfo } from '../shared/release'
export type { ReleaseInfo } from '../shared/release'

// Which AI makes the videos ("claude" or "codex"). Defined with the model lists in shared/models.ts.
export type { AiId, FreeModel, FreeProvider, FreeRequestsLeft } from '../shared/models'

// ---------------------------------------------------------------------------
// Shared types: the screens and the main process both use these.
// ---------------------------------------------------------------------------

// What the AI check (Claude Code or Codex) sends back. Only yes/no and the version: no account info.
export type AiStatus = {
  installed: boolean
  signedIn: boolean
  version?: string
  // Codex only: signed in with an API key instead of a ChatGPT account (the user pays per use)
  apiKey?: boolean
  // Codex only: its safety sandbox doesn't work on this computer, so Wrenn won't run it
  sandboxMissing?: boolean
}

// What "Install" sends back. message is plain words for the screen.
export type InstallResult = { ok: true } | { ok: false; message: string }

export type SizeId = 'reels' | 'feed' | 'square' | 'youtube'

// Saved in a settings file on this computer, so they survive closing the app
export type Settings = {
  // True once setup found Claude Code, so setup doesn't show on every launch
  setupDone: boolean
  // ElevenLabs key (optional, for ElevenLabs music now and voiceover later).
  // Stored encrypted when Windows allows it. The name stays "voiceoverKey" so saved settings keep working.
  voiceoverKey: string
  // Which AI makes the videos. "codex" is shown as "ChatGPT" on screens.
  ai: AiId
  // The model id for that AI, always one from MODELS[ai] in shared/models.ts.
  // For the free AI: '' (pick for me) or an OpenRouter free model id.
  model: string
  // The model last used with each of the other AIs, so switching back brings the user's own pick back
  otherModels?: Partial<Record<AiId, string>>
  // The free AI: which service, and the user's own free key for each one. Stored encrypted like
  // the ElevenLabs key. Only ever sent to that service.
  freeProvider: FreeProvider
  openrouterKey: string
  geminiKey: string
  // Look check: before rendering, the AI looks at stills of its video and fixes what looks bad.
  // On by default. Off is faster and uses less of the user's plan.
  lookCheck: boolean
  // Claude and ChatGPT only: 3 ideas to pick from before the video is made
  ideasFirst: boolean
  // The Wrenn logo on the last second of each video. On by default, the user can turn it off.
  watermark: boolean
}

// Where the video's music comes from
//   wrenn      -> a free (CC0) song that ships inside Wrenn, picked for the vibe (the default)
//   own        -> the user's own song (musicFile is its real path on disk)
//   elevenlabs -> ElevenLabs makes a song with the user's own key (from Settings)
//   none       -> no music (sound effects only)
export type MusicChoice = 'wrenn' | 'own' | 'elevenlabs' | 'none'

// The voiceover on the template path
//   none -> no voice (the default)
//   own  -> the user's own recording (voiceFile is its real path on disk)
//   ai   -> the AI writes a short script, ElevenLabs reads it with the user's own key
export type VoiceChoice = 'none' | 'own' | 'ai'
export type { AiVoiceId } from '../shared/voices'

// A finished video in Videos\Wrenn
export type VideoInfo = {
  id: string
  fileName: string
  // Full path on disk (for "Saved to")
  filePath: string
  // Address the screens can play: wrenn-media://video/<file name>
  url: string
  kind: 'template' | 'edit'
  size: SizeId
  // ISO date string
  createdAt: string
  // The brand name, e.g. "Trackr". Older videos don't have one.
  title?: string
  // The text to post with it (caption, hashtags, first comment), when the AI wrote one
  caption?: PostCaption
  // Which video this is a version of ("Fix this" makes new versions). Older videos don't have it.
  job?: { id: string; version: number }
}

// A "My own prompt" template the user saved (in custom-templates.json on this computer)
export type CustomTemplate = {
  // Like "custom-1a2b3c4d5e6f"
  id: string
  name: string
  // The user's prompt: the creative brief for the video
  prompt: string
  // "Where it's from": the creator or a link. Shown as "Inspired by ...".
  credit?: string
  // ISO date string
  createdAt: string
}

// What the "My own prompt" form sends
export type NewCustomTemplate = { name: string; prompt: string; credit?: string }

// A file "Grab from my site" saved on this computer. data is the file itself, so the
// screen can show it (and a thumbnail) like a normal upload.
export type GrabbedFile = { path: string; name: string; type: string; data: Uint8Array }

// What "Grab from my site" found on the user's website
export type SiteGrab = {
  url: string
  // Screenshots: desktop width first, then phone width
  photos: GrabbedFile[]
  logo?: GrabbedFile
  // Font files from the site itself, named like "Inter-700.woff2"
  fonts: GrabbedFile[]
  // Main colors as hex, like "#219EBC"
  colors: string[]
  // Font names from the headline and body text, like "Inter"
  fontFamilies: string[]
}

// The brand bits from the user's website that go into brief.json
export type SiteBrand = { url: string; colors: string[]; fonts: string[] }

// What Wrenn would copy from the user's project folder (main/projectFolder.ts)
export type ProjectScan = {
  count: number
  bytes: number
  kinds: Record<'styles' | 'code' | 'images' | 'fonts' | 'readme', number>
  // Useful looking files that stay out because they may hold a secret
  leftOut: number
}
export type PickedProject = ProjectScan & { folder: string; name: string }

// Everything the template path collected
export type JobRequest = {
  templateId: string
  size: SizeId
  length: '15' | '30' | '60'
  vibe: 'playful' | 'clean' | 'bold' | 'calm'
  brandName: string
  endingText: string
  // What the app does, in one or two sentences (up to 300 letters). Empty when skipped.
  about?: string
  // "Extra instructions" from Advanced (up to 1000 letters). Empty when skipped.
  extra?: string
  // Real paths on disk (from getPathForFile). Fonts are .woff2, .woff, .ttf or .otf.
  files: { path: string; role: 'photo' | 'recording' | 'logo' | 'font' }[]
  music: MusicChoice
  // Only when music is "own": real path of the song (.mp3, .wav, .m4a, .aac, .ogg, .flac)
  musicFile?: string
  // Colors and font names from "Grab from my site". Missing when the user didn't use it.
  site?: SiteBrand
  // From "GitHub release": the version and changes, so the video says what's new
  release?: ReleaseInfo
  // The user's project folder, only one they picked in Wrenn's own window (pickProject)
  projectFolder?: string
  // The voiceover. Missing means no voice (older screens don't send it).
  voice?: VoiceChoice
  // Only when voice is "own": real path of the recording (same file types as a song)
  voiceFile?: string
  // Only when voice is "ai": which voice reads it (see shared/voices.ts)
  aiVoice?: AiVoiceId
  // With a voiceover (own or AI): write down what it says and burn it in as subtitles
  voiceSubtitles?: boolean
  // "Talk + subtitles" only: real path of the user's talking video or voice recording,
  // how the subtitles look, and "Add a little motion"
  talkFile?: string
  subtitles?: SubtitleSettings
  motion?: boolean
}

// Sent by the main process while a video is being made
//   waiting-for-claude -> the job folder is ready, Claude Code works in the background, waiting for done.json
//   making-ideas       -> "Three ideas first" (main/jobs/ideasFirst.ts): the AI makes 3 ideas with one frame each
//   pick-idea          -> the ideas are ready (ideas), waiting for pickIdea
//   checking-look      -> look check (Settings): Wrenn takes stills and the AI fixes what looks bad
//   rendering          -> turning the scene into an MP4 (frame / total)
//   preparing-files    -> only with a recording that needs converting (iPhone), before the AI:
//                         making an MP4 of it (message says which file and how far)
//   listening          -> "Talk + subtitles" only, before the AI: the speech model (first time) and
//                         writing down the talk (message says which)
//   recording-voice    -> AI voice only: ElevenLabs reads the AI's script
//   adding-subtitles   -> "Talk + subtitles" only: burning the subtitles into the MP4
//   adding-sound       -> mixing the music and sound effects into the MP4 (message may say e.g. "Making your song")
//   done               -> finished, video is set
//   failed             -> something broke, message says what (plain words)
//   cancelled          -> the user pressed Cancel
// One of the 3 ideas. picture: its frame as a data URL. folder: its page in the job folder.
export type VideoIdea = { name: string; idea: string; picture: string; folder: string }
// The number of an idea, "Pick for me", "Show 3 new ones" (once), or no ideas at all
export type IdeaChoice = 0 | 1 | 2 | 'any' | 'new' | 'skip'

export type JobEvent = {
  jobId: string
  stage:
    | 'preparing-files'
    | 'listening'
    | 'making-ideas'
    | 'pick-idea'
    | 'waiting-for-claude'
    | 'checking-look'
    | 'rendering'
    | 'adding-subtitles'
    | 'recording-voice'
    | 'adding-sound'
    | 'done'
    | 'failed'
    | 'cancelled'
  frame?: number
  total?: number
  video?: VideoInfo
  message?: string
  // Only while it's being made: how far along the whole video is (0 to 1),
  // and about how many seconds are left (a guess from past videos, see main/eta.ts)
  progress?: number
  secondsLeft?: number
  // True when it changes a finished video ("Fix this")
  fixing?: boolean
  // The video's size, for the picture on the waiting screen
  size?: SizeId
  // Only with pick-idea: the ideas, and whether "Show 3 new ones" is still there
  ideas?: VideoIdea[]
  canAskAgain?: boolean
  // True when this job has the look check (the screen then shows its step)
  lookCheck?: boolean
  // True when this job has the AI voice (the screen then shows "Recording the voice")
  aiVoice?: boolean
  // True when a recording had to be converted (the screen then shows "Getting your files ready")
  preparing?: boolean
  // True for "Talk + subtitles" (the screen then shows "Listening to your talk" and "Adding the subtitles")
  talk?: boolean
  // True when the voiceover gets subtitles (the screen then shows "Adding the subtitles" after the voice)
  voiceSubtitles?: boolean
}

// A real frame of the video that's being made, for the waiting screen
export type JobPicture = { jobId: string; seconds: number; src: string }

// "Edit my video" (see main/edit/). One-tap color looks for the user's own footage.
export type EditLook = 'none' | 'natural' | 'warm' | 'cool' | 'punchy' | 'film' | 'bw'

// What Wrenn read from the picked video, plus a small still of each look (JPEG data URLs)
export type EditProbe = {
  duration: number
  width: number
  height: number
  hasAudio: boolean
  looks: { id: EditLook; still: string }[]
}

// Everything the edit path sends. Paths are real paths on disk (from getPathForFile).
export type EditRequest = {
  video: string
  cutPauses: boolean
  cleanAudio: boolean
  // Wrenn's songs for a vibe, the user's own song, or none (no ElevenLabs on this path yet)
  music: 'wrenn' | 'own' | 'none'
  vibe: 'playful' | 'clean' | 'bold' | 'calm'
  // Only when music is "own"
  musicFile?: string
  // The user's own voiceover (optional)
  voiceover?: string
  // Keep the video's own sound under the voiceover and music
  keepOriginalSound: boolean
  look: EditLook
  size: SizeId | 'keep'
  // The editor's "All 4 sizes": the edit is saved once for each size (size is then ignored)
  allSizes?: boolean
  // The editor's timeline (see shared/timeline.ts). When it's there, Wrenn uses it instead of
  // cutPauses, music and voiceover: the user's own cuts, voice clips and sounds.
  timeline?: Timeline
  // Subtitles burned into the editor's export (off when missing)
  subtitles?: SubtitleSettings
}

// What the editor can add to the Music and sound track. file is the real path, url plays it.
export type EditSounds = {
  songs: { vibe: 'playful' | 'clean' | 'bold' | 'calm'; name: string; file: string; url: string }[]
  effects: { type: string; name: string; file: string; url: string }[]
}

// Sent while a video is being edited. step: where it is (the screen shows these as a list).
//   reading -> reading the video, music -> getting the song ready, cutting -> finding the pauses,
//   saving -> the one big ffmpeg run (progress 0 to 1)
//   speech-model -> downloading the speech model (first time only), subtitles -> writing down the talk
export type EditStep = 'reading' | 'cutting' | 'music' | 'speech-model' | 'subtitles' | 'saving'
export type EditEvent = {
  jobId: string
  stage: 'working' | 'done' | 'failed' | 'cancelled'
  step?: EditStep
  // 0 to 1, for the whole edit
  progress?: number
  video?: VideoInfo
  // Plain words: why it failed, or a short note for the Done screen
  message?: string
}

// ---------------------------------------------------------------------------
// The safe bridge: the screens can only call the actions listed here, nothing else.
// ---------------------------------------------------------------------------
const api = {
  // Opens Wrenn's video folder in File Explorer. Resolves to an error message, or "".
  openOutputFolder: (): Promise<string> => ipcRenderer.invoke('open-output-folder'),
  // Puts text on the clipboard (the Copy buttons on the Done screen)
  copyText: (text: string): Promise<void> => ipcRenderer.invoke('copy-text', text),
  // Launch pack: a README GIF and WebP and two share pictures, in a folder next to the video.
  // Takes a few seconds. Rejects with a plain message.
  makeLaunchPack: (fileName: string): Promise<void> => ipcRenderer.invoke('make-launch-pack', fileName),
  // Opens that folder. Resolves to an error message, or "".
  openLaunchPack: (fileName: string): Promise<string> => ipcRenderer.invoke('open-launch-pack', fileName),

  // Is this AI (Claude Code or Codex) installed and signed in?
  checkAi: (ai: AiId): Promise<AiStatus> => ipcRenderer.invoke('check-ai', ai),
  // Opens the AI's own sign-in window (which opens the browser)
  openAiSignIn: (ai: AiId): Promise<void> => ipcRenderer.invoke('open-ai-sign-in', ai),
  // Installs the AI in the background with its maker's own installer (takes about a minute)
  installAi: (ai: AiId): Promise<InstallResult> => ipcRenderer.invoke('install-ai', ai),
  // The free AI: does this key work? Sends it only to that service. Resolves to '' if it works,
  // or plain words for why not.
  checkFreeKey: (provider: FreeProvider, key: string): Promise<string> =>
    ipcRenderer.invoke('check-free-key', provider, key),
  // The free models the user can pick (Gemini uses the saved key). [] if the list can't be fetched.
  freeModels: (provider: FreeProvider): Promise<FreeModel[]> => ipcRenderer.invoke('free-models', provider),
  // The free requests left today with the saved key. undefined when the service doesn't say.
  freeRequestsLeft: (): Promise<FreeRequestsLeft | undefined> => ipcRenderer.invoke('free-requests-left'),

  // The real path of a file the user dropped or picked (needed to copy it into a job)
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  // Settings saved on this computer
  getSettings: (): Promise<Settings> => ipcRenderer.invoke('get-settings'),
  saveSettings: (changes: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('save-settings', changes),

  // The editor's saved work (see main/editDraft.ts): read when the app opens, saved after changes
  loadEditDraft: (): Promise<unknown> => ipcRenderer.invoke('load-edit-draft'),
  saveEditDraft: (draft: unknown): Promise<boolean> => ipcRenderer.invoke('save-edit-draft', draft),
  clearEditDraft: (): Promise<void> => ipcRenderer.invoke('clear-edit-draft'),

  // Every video in Videos\Wrenn, newest first
  listVideos: (): Promise<VideoInfo[]> => ipcRenderer.invoke('list-videos'),

  // "My own prompt" templates saved on this computer
  listCustomTemplates: (): Promise<CustomTemplate[]> => ipcRenderer.invoke('list-custom-templates'),
  saveCustomTemplate: (template: NewCustomTemplate): Promise<CustomTemplate> =>
    ipcRenderer.invoke('save-custom-template', template),
  deleteCustomTemplate: (id: string): Promise<void> => ipcRenderer.invoke('delete-custom-template', id),

  // Opens the user's website in a hidden window: screenshots, logo, colors and fonts.
  // Takes about 20 seconds. One at a time.
  grabSite: (url: string): Promise<SiteGrab> => ipcRenderer.invoke('grab-site', url),

  // Records a short demo video of a public website (scrolls down it with a soft cursor).
  // Takes about a minute. One at a time, shared with grabSite.
  recordSiteDemo: (url: string): Promise<GrabbedFile> => ipcRenderer.invoke('record-site-demo', url),

  // Reads a public GitHub release (or a repo's latest) from GitHub's API: version and changes.
  // Rejects with a plain message.
  readRelease: (url: string): Promise<ReleaseInfo> => ipcRenderer.invoke('read-github-release', url),

  // Opens a window to pick the user's project folder, and counts what would go to the AI.
  // Undefined when they close it. Rejects with a plain message.
  pickProject: (): Promise<PickedProject | undefined> => ipcRenderer.invoke('pick-project'),

  // Makes the job folder, runs Claude Code in it in the background, and starts waiting for it
  startJob: (request: JobRequest): Promise<{ jobId: string }> => ipcRenderer.invoke('start-job', request),
  // Opens Claude Code in the job folder again (if the user closed the window)
  openClaudeInJob: (jobId: string): Promise<void> => ipcRenderer.invoke('open-claude-in-job', jobId),
  cancelJob: (jobId: string): Promise<void> => ipcRenderer.invoke('cancel-job', jobId),
  // "Fix this" on a finished video. Progress comes back as job events.
  fixInfo: (video: string): Promise<FixInfo> => ipcRenderer.invoke('fix-info', video),
  startFix: (fix: FixRequest): Promise<{ jobId: string }> => ipcRenderer.invoke('start-fix', fix),
  pickIdea: (jobId: string, choice: IdeaChoice): Promise<void> => ipcRenderer.invoke('pick-idea', jobId, choice),
  // Listen for progress. Returns a function that stops listening.
  onJobEvent: (callback: (event: JobEvent) => void): (() => void) => {
    const listener = (_: unknown, event: JobEvent): void => callback(event)
    ipcRenderer.on('job-event', listener)
    return () => {
      ipcRenderer.removeListener('job-event', listener)
    }
  },

  onJobPicture: (callback: (picture: JobPicture) => void): (() => void) => {
    const listener = (_: unknown, picture: JobPicture): void => callback(picture)
    ipcRenderer.on('job-picture', listener)
    return () => {
      ipcRenderer.removeListener('job-picture', listener)
    }
  },

  // "Edit my video": read a video (length, size, look stills), edit it, stop it, follow it
  probeEdit: (video: string): Promise<EditProbe> => ipcRenderer.invoke('edit-probe', video),
  startEdit: (request: EditRequest): Promise<{ jobId: string }> => ipcRenderer.invoke('start-edit', request),
  cancelEdit: (jobId: string): Promise<void> => ipcRenderer.invoke('cancel-edit', jobId),
  // The editor: the parts to keep when the pauses are cut (seconds in the video), Wrenn's
  // songs and sound effects, saving a microphone recording (resolves to its path), and asking
  // for the microphone (false when the computer says no)
  editPauses: (video: string): Promise<{ start: number; end: number }[]> => ipcRenderer.invoke('edit-pauses', video),
  editSounds: (): Promise<EditSounds> => ipcRenderer.invoke('edit-sounds'),
  // The AI voice (ElevenLabs, the user's key) reads a text: the MP3's path and its bytes
  speakText: (text: string, voice: AiVoiceId): Promise<{ path: string; data: Uint8Array<ArrayBuffer> }> => ipcRenderer.invoke('speak-text', text, voice),
  saveRecording: (data: Uint8Array): Promise<string> => ipcRenderer.invoke('save-recording', data),
  askMicrophone: (): Promise<boolean> => ipcRenderer.invoke('ask-microphone'),
  // Subtitles: is the speech model on this computer yet, and how big the one-time download is (MB)
  speechModel: (): Promise<{ ready: boolean; mb: number }> => ipcRenderer.invoke('speech-model'),
  onEditEvent: (callback: (event: EditEvent) => void): (() => void) => {
    const listener = (_: unknown, event: EditEvent): void => callback(event)
    ipcRenderer.on('edit-event', listener)
    return () => {
      ipcRenderer.removeListener('edit-event', listener)
    }
  },

  // A newer Wrenn was downloaded in the background (installed app only, see main/updates.ts).
  // Gets the new version number. Returns a function that stops listening.
  onUpdateReady: (callback: (version: string) => void): (() => void) => {
    const listener = (_: unknown, version: string): void => callback(version)
    ipcRenderer.on('update-ready', listener)
    return () => {
      ipcRenderer.removeListener('update-ready', listener)
    }
  },
  // Closes Wrenn, installs the downloaded update, and opens Wrenn again
  installUpdate: (): Promise<void> => ipcRenderer.invoke('install-update')
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
