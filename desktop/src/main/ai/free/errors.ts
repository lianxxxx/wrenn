// What the free AI says when something goes wrong, in plain words for the screen.
// Never put anything from the provider's answer or the key into these: the provider's own
// error text can repeat the key, so only the HTTP status (and a few words we look for) count.

export const FREE_ERRORS = {
  // Words from the spec (docs/superpowers/specs/2026-12-19-free-ai-design.md)
  limit: "You've used today's free videos. Try again tomorrow, or switch to Claude or ChatGPT in Settings.",
  badKey: "Wrenn couldn't use your free key. Check it in Settings, or paste a new one.",
  offline: "Wrenn can't reach the free AI. Check your internet connection and try again.",
  slow: "The free AI didn't answer in time. Try again in a few minutes.",
  failed: 'The free AI had a problem. Try again in a few minutes, or pick another free model in Settings.',
  outOfSteps: 'The free AI ran out of steps before your video was ready. Try again, or pick another free model in Settings.',
  noModel: "Wrenn couldn't find a free model to use right now. Try again later, or switch to Claude or ChatGPT in Settings."
} as const

// An error the screen can show as it is
export class FreeAiError extends Error {}

// An HTTP error -> the words for the screen. body is only searched for "API key", which is how
// Google says a key is wrong (with a 400).
export function messageForStatus(status: number, body: string): string {
  if (status === 429 || status === 402) return FREE_ERRORS.limit
  if (status === 401 || status === 403) return FREE_ERRORS.badKey
  if (status === 400 && /api[ _-]?key/i.test(body)) return FREE_ERRORS.badKey
  return FREE_ERRORS.failed
}

// A fetch that threw. Our own timeout says "too slow", a cancel passes through, anything else
// means the internet or the provider can't be reached.
export function messageForFetchError(error: unknown): string {
  const name = (error as { name?: unknown })?.name
  if (name === 'TimeoutError') return FREE_ERRORS.slow
  return FREE_ERRORS.offline
}
