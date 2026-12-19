// The AI voices Wrenn offers (ElevenLabs premade voices, read with the user's own key).
// Plain values only, so the screens and the main process can both import this file.
// The ElevenLabs ids live here and nowhere else: the page only ever sends our short id.

export type AiVoiceId = 'sarah' | 'george' | 'laura' | 'charlie'

export const AI_VOICES: { id: AiVoiceId; name: string; hint: string; elevenLabsId: string }[] = [
  { id: 'sarah', name: 'Sarah', hint: 'Warm and clear', elevenLabsId: 'EXAVITQu4vr4xnSDxMaL' },
  { id: 'george', name: 'George', hint: 'Calm and deep', elevenLabsId: 'JBFqnCBsd6RMkjVDRZzb' },
  { id: 'laura', name: 'Laura', hint: 'Bright and upbeat', elevenLabsId: 'FGY2WhTYpPnrIDTdsKH5' },
  { id: 'charlie', name: 'Charlie', hint: 'Easygoing', elevenLabsId: 'IKne3meq5aSn9XLyUdCD' }
]

export const DEFAULT_AI_VOICE: AiVoiceId = 'sarah'

export function isAiVoiceId(value: unknown): value is AiVoiceId {
  return AI_VOICES.some((v) => v.id === value)
}

// The ElevenLabs id for one of our voices (the default voice for anything unknown)
export function elevenLabsVoiceId(id: unknown): string {
  return (AI_VOICES.find((v) => v.id === id) ?? AI_VOICES[0]).elevenLabsId
}
