// Limits and lists both sides use: the screens (to stop typing or pick files) and
// the main process (to check what it gets).
// Plain values only, so the renderer and main can both import this file.

// Making a video: how many files, and the longest brand name or ending text
export const MAX_JOB_FILES = 25
export const MAX_SHORT_TEXT = 200

// "What does it do?" box: one or two sentences
export const MAX_ABOUT = 300

// Sound files Wrenn can mix in: the user's own song, and the songs and effects that ship with Wrenn
export const AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']

// Voice files can also be recordings made in Wrenn (.webm, see edit/sounds.ts)
export const VOICE_EXTS = [...AUDIO_EXTS, '.webm']

// Font files a video can use: the user's own, and the ones from their site
export const FONT_EXTS = ['.woff2', '.woff', '.ttf', '.otf']

// The vibes a video can have
export const VIBES = ['playful', 'clean', 'bold', 'calm'] as const

// "Extra instructions" under Advanced: a short note, not a whole prompt
export const MAX_EXTRA = 1000

// The AI voice in the editor: what one clip can say (about a minute of talking)
export const MAX_VOICE_TEXT = 1000

// "My own prompt" templates
export const MAX_TEMPLATE_NAME = 60
export const MAX_CUSTOM_PROMPT = 4000
// "Where it's from": a creator's name or a link
export const MAX_CREDIT = 200
// How many saved templates Wrenn keeps
export const MAX_CUSTOM_TEMPLATES = 50

// "Grab from my site": the website address the user pastes
export const MAX_SITE_URL = 500
