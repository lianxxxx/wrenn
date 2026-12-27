// What the free AI says when something goes wrong, in plain words for the screen.
// Never put anything from the provider's answer or the key into these: the provider's own
// error text can repeat the key, so only the HTTP status (and a few words we look for) count.

export const FREE_ERRORS = {
  // Words from the spec (docs/superpowers/specs/2026-12-19-free-ai-design.md)
  limit: "You've used today's free videos. Try again tomorrow, or switch to Claude or ChatGPT in Settings.",
  badKey: "Wrenn couldn't use your free key. Check it in Settings, or paste a new one.",
  busy: 'The free AI is very busy right now. Wait a few minutes and try again, or pick another free model in Settings.',
  privacy:
    'OpenRouter is blocking free models for your key. Open openrouter.ai/settings/privacy, allow free models, then try again.',
  offline: "Wrenn can't reach the free AI. Check your internet connection and try again.",
  slow: "The free AI didn't answer in time. Try again in a few minutes.",
  failed: 'The free AI had a problem. Try again in a few minutes, or pick another free model in Settings.',
  outOfSteps: 'The free AI ran out of steps before your video was ready. Try again, or pick another free model in Settings.',
  noModel: "Wrenn couldn't find a free model to use right now. Try again later, or switch to Claude or ChatGPT in Settings."
} as const

// An error the screen can show as it is
// kind says what the loop may do about it (loop.ts): wait and retry, try another model, or stop.
//   busy   -> too many requests right now: wait a little, then retry
//   model  -> this model or its host failed: retry once, then try another model
//   slow   -> no answer in time: try another model
//   offline-> the connection dropped: retry once
//   stop   -> nothing to retry (wrong key, daily limit, cancelled)
export type FreeErrorKind = 'busy' | 'model' | 'slow' | 'offline' | 'stop'

export class FreeAiError extends Error {
  constructor(
    message: string,
    readonly kind: FreeErrorKind = 'stop',
    // How long the provider asked us to wait, if it said so
    readonly waitMs?: number
  ) {
    super(message)
  }
}

// An HTTP error -> the words for the screen. body is only searched for a few known words:
// "API key" (how Google says a key is wrong, with a 400), "per day" (the daily limit, not just
// too many requests this minute), and "data policy" (OpenRouter's privacy setting).
export function messageForStatus(status: number, body: string): string {
  if (status === 402) return FREE_ERRORS.limit
  if (status === 429) return /per[-_ ]?day|daily/i.test(body) ? FREE_ERRORS.limit : FREE_ERRORS.busy
  if (status === 404 && /data policy|privacy/i.test(body)) return FREE_ERRORS.privacy
  if (status === 401 || status === 403) return FREE_ERRORS.badKey
  if (status === 400 && /api[ _-]?key/i.test(body)) return FREE_ERRORS.badKey
  return FREE_ERRORS.failed
}

export function errorForStatus(status: number, body: string, waitMs?: number): FreeAiError {
  const message = messageForStatus(status, body)
  if (message === FREE_ERRORS.busy) return new FreeAiError(message, 'busy', waitMs)
  return new FreeAiError(message, message === FREE_ERRORS.failed ? 'model' : 'stop')
}

export function errorForFetch(error: unknown): FreeAiError {
  const message = messageForFetchError(error)
  return new FreeAiError(message, message === FREE_ERRORS.slow ? 'slow' : 'offline')
}

// A fetch that threw. Our own timeout says "too slow", a cancel passes through, anything else
// means the internet or the provider can't be reached.
export function messageForFetchError(error: unknown): string {
  const name = (error as { name?: unknown })?.name
  if (name === 'TimeoutError') return FREE_ERRORS.slow
  return FREE_ERRORS.offline
}
