// Which AI makes the videos, and the models the user can pick for each one in Settings.
// Both sides use this: the screens (the model picker) and the main process (settings and the
// command line). Plain values only, so the renderer and main can both import this file.
//
// Only ids from these lists ever reach a command line, so they double as an allow list.

// claude -> the user's own Claude Code
// codex  -> the user's own Codex CLI (shown as "ChatGPT" on screens)
export type AiId = 'claude' | 'codex'

export const AI_IDS: AiId[] = ['claude', 'codex']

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
  ]
}

// What new users start on. Claude: the middle model (Sonnet makes good videos and lasts longer
// on the plan). ChatGPT: the strong one, since the lighter one makes weak videos.
export const DEFAULT_MODEL: Record<AiId, string> = {
  claude: 'sonnet',
  codex: 'gpt-6-astra'
}

export function isAiId(value: unknown): value is AiId {
  return typeof value === 'string' && (AI_IDS as string[]).includes(value)
}

// Is this model one of ours, for this AI? (so "opus" never goes to ChatGPT)
export function isModelFor(ai: AiId, model: unknown): boolean {
  return typeof model === 'string' && MODELS[ai].some((option) => option.id === model)
}
