// Which AI makes the videos, and the models the user can pick for each one in Settings.
// Both sides use this: the screens (the model picker) and the main process (settings and the
// command line). Plain values only, so the renderer and main can both import this file.
//
// Only ids from these lists ever reach a command line, so they double as an allow list.

// claude -> the user's own Claude Code
// codex  -> the user's own Codex CLI (shown as "ChatGPT" on screens)
// free   -> a free model from OpenRouter or Google Gemini, with the user's own free key
//           (main/ai/free.ts). Nothing to install.
export type AiId = 'claude' | 'codex' | 'free'

export const AI_IDS: AiId[] = ['claude', 'codex', 'free']

// Where the free AI comes from
export type FreeProvider = 'openrouter' | 'gemini'
export const FREE_PROVIDERS: FreeProvider[] = ['openrouter', 'gemini']

export function isFreeProvider(value: unknown): value is FreeProvider {
  return typeof value === 'string' && (FREE_PROVIDERS as string[]).includes(value)
}

// A free model the user can pick (fetched from the provider, see main/ai/free/providers.ts).
// images: it can see pictures (the screenshots, and the look check's stills).
export type FreeModel = { id: string; label: string; best?: boolean; images: boolean }

// How many free requests are left today (OpenRouter counts them, Gemini doesn't say)
export type FreeRequestsLeft = { left: number; limit: number }

// OpenRouter free model ids: plain letters, numbers, - . _ / and ending in ":free", so a paid
// model can never be picked
export function isFreeModelId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 120 && /^[a-z0-9][\w.-]*\/[\w.:-]+:free$/i.test(id)
}

// best: gets the "Best videos" label in Settings
export type ModelOption = { id: string; label: string; best?: boolean }

// Picked on 2026-12-04.
// Claude: Claude Code's own aliases ("sonnet", "opus"). They always point at the newest
// model of that kind, so they age better than full model names.
// ChatGPT: from `codex debug models` (codex-cli 0.154.0), the models with visibility "list".
// Only two were listed: GPT-6-Astra (the strongest coding model) and GPT-5.6-Luna (the
// lighter, faster one). Astra is the default (Lian, 2026-12-05): a real test video with Luna had
// text in the corners, missing spaces and a made-up stat, so Luna is too weak to start on.
export const MODELS: Record<AiId, ModelOption[]> = {
  claude: [
    { id: 'sonnet', label: 'Sonnet' },
    { id: 'opus', label: 'Opus', best: true }
  ],
  codex: [
    { id: 'gpt-5.6-luna', label: 'GPT-5.6-Luna' },
    { id: 'gpt-6-astra', label: 'GPT-6-Astra', best: true }
  ],
  // The free models come from the provider's own list (they change often), not from here
  free: []
}

// What new users start on. Claude: Opus since v2 (Lian, 2026-12-29), it makes the best videos. A plan
// without Opus gets Sonnet for that video (jobs/aiRun.ts). ChatGPT: the strong one, since the lighter one makes weak videos.
export const DEFAULT_MODEL: Record<AiId, string> = {
  claude: 'opus',
  codex: 'gpt-6-astra',
  // '' means "pick for me": the best free model the provider has right now
  free: ''
}

// Used when the plan doesn't have Opus, and for people who set up Wrenn before Opus was the default
export const CLAUDE_FALLBACK_MODEL = 'sonnet'

export function isAiId(value: unknown): value is AiId {
  return typeof value === 'string' && (AI_IDS as string[]).includes(value)
}

// Is this model one of ours, for this AI? (so "opus" never goes to ChatGPT)
// For the free AI: '' (pick for me) or an OpenRouter free model id.
export function isModelFor(ai: AiId, model: unknown): boolean {
  if (ai === 'free') return model === '' || isFreeModelId(model)
  return typeof model === 'string' && MODELS[ai].some((option) => option.id === model)
}
