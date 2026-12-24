// The voiceover parts of a template job, kept here so jobs.ts only calls three functions:
//   checkVoice   -> checks what the page sent (like the music check)
//   prepareVoice -> copies the user's recording into the job folder and tells the AI about the voice
//   (makeAiVoice in aiVoice.ts runs after rendering, for the AI voice)

import { appendFile, copyFile, mkdir, stat } from 'fs/promises'
import { basename, extname, isAbsolute, join } from 'path'

import type { JobRequest, VoiceChoice } from '../../preload'
import { AUDIO_EXTS } from '../../shared/limits'
import { DEFAULT_AI_VOICE, isAiVoiceId } from '../../shared/voices'
import { getSettings } from '../settings'
import { videoDuration } from './mix'
import { aiVoiceSection, ownVoiceSection } from './voice'

const VOICE_CHOICES: VoiceChoice[] = ['none', 'own', 'ai']
// .webm: recorded in Wrenn (edit/sounds.ts)
const VOICE_EXTS = [...AUDIO_EXTS, '.webm']
const MAX_VOICE_BYTES = 200 * 1024 * 1024

export type CheckedVoice = Pick<JobRequest, 'voice' | 'voiceFile' | 'aiVoice'>

// Throws an Error with a plain message the screen can show
export async function checkVoice(r: Record<string, unknown>): Promise<CheckedVoice> {
  // Older screens don't send it: no voice
  const voice: VoiceChoice = r.voice === undefined ? 'none' : (r.voice as VoiceChoice)
  if (!VOICE_CHOICES.includes(voice)) throw new Error('Pick a voice option.')

  if (voice === 'own') {
    const f = r.voiceFile
    if (typeof f !== 'string' || !isAbsolute(f)) throw new Error("Your voiceover couldn't be read. Try adding it again.")
    const name = basename(f)
    if (!VOICE_EXTS.includes(extname(f).toLowerCase())) {
      throw new Error(`"${name}" isn't a sound file Wrenn can use. Use an MP3, WAV, M4A, AAC, OGG or FLAC file.`)
    }
    const info = await stat(f).catch(() => null)
    if (!info || !info.isFile()) throw new Error(`Wrenn can't find "${name}" anymore. Try adding it again.`)
    if (info.size > MAX_VOICE_BYTES) throw new Error(`"${name}" is too big. Use a voiceover under 200 MB.`)
    return { voice, voiceFile: f }
  }

  if (voice === 'ai') {
    if (!(await getSettings()).voiceoverKey) {
      throw new Error('Add your ElevenLabs key in Settings first, or pick another voice option.')
    }
    return { voice, aiVoice: isAiVoiceId(r.aiVoice) ? r.aiVoice : DEFAULT_AI_VOICE }
  }

  return { voice: 'none' }
}

// Copies the user's own recording to voice/own.<ext> (not assets/, so the AI doesn't treat it
// as a picture) and adds the voice section to CLAUDE.md. Call before CLAUDE.md is copied to AGENTS.md.
// Returns what goes in brief.json, and where the recording went.
export async function prepareVoice(
  request: CheckedVoice,
  dir: string
): Promise<{ brief: Record<string, unknown>; ownVoiceFile?: string }> {
  if (request.voice === 'own' && request.voiceFile) {
    await mkdir(join(dir, 'voice'), { recursive: true })
    const ownVoiceFile = join(dir, 'voice', `own${extname(request.voiceFile).toLowerCase()}`)
    await copyFile(request.voiceFile, ownVoiceFile)
    const seconds = await videoDuration(ownVoiceFile)
    await appendFile(join(dir, 'CLAUDE.md'), ownVoiceSection(), 'utf8')
    return {
      brief: { voiceover: { kind: 'own', ...(seconds ? { seconds: Math.round(seconds * 10) / 10 } : {}) } },
      ownVoiceFile
    }
  }
  if (request.voice === 'ai') {
    await appendFile(join(dir, 'CLAUDE.md'), aiVoiceSection(), 'utf8')
    return { brief: { voiceover: { kind: 'ai' } } }
  }
  return { brief: {} }
}
