// The two free AI services and their models. Both speak the "OpenAI style" chat API, so the
// same small client (loop.ts) works with either one; only the address differs.
//
// Checked 2026-12-19 (see the spec):
// - OpenRouter: free models have ids ending in ":free". Its model list is public and says which
//   models can use tools ("supported_parameters") and see pictures ("architecture.input_modalities").
// - Gemini (Google AI Studio key): the OpenAI style address is .../v1beta/openai. Its model list
//   needs the key and has ids like "models/gemini-2.5-flash". We pick the newest Flash from it
//   instead of writing a name here that Google may retire.
// No electron here, so the tests can use this file directly.

import { isFreeModelId, type FreeModel, type FreeProvider, type FreeRequestsLeft } from '../../../shared/models'
import { FREE_ERRORS, FreeAiError, messageForFetchError, messageForStatus } from './errors'

export type ProviderInfo = {
  // The OpenAI style API, without a / at the end
  baseUrl: string
}

const PROVIDERS: Record<FreeProvider, ProviderInfo> = {
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }
}

// Test-only: the tests point both providers at a fake server on this computer
export function baseUrlFor(provider: FreeProvider): string {
  const test = process.env.WRENN_TEST_FREE_BASE_URL
  if (test && /^http:\/\/127\.0\.0\.1:\d+\//.test(test)) return test.replace(/\/$/, '')
  return PROVIDERS[provider].baseUrl
}

// Free models worth trying first, best first (checked against OpenRouter's list 2026-12-27).
// The ones that see pictures come first: the video is built from the user's screenshots, and only
// they can do the look check. The first one OpenRouter still has gets the "Best videos" label and
// is used when the user hasn't picked one.
const BEST = [
  'particle-ai/particle',
  'nvidia/nemotron-3.5-super-vl',
  'google/gemma-4-31b',
  'google/gemma-4-26b',
  'qwen/qwen3-coder', 'deepseek/deepseek-chat', 'z-ai/glm', 'moonshotai/kimi', 'openai/gpt-oss', 'prime-intellect/intellect', 'nvidia/nemotron-3-ultra', 'deepseek/']

// Too small, or made for something else: fine to pick by hand, but Wrenn never picks these itself
const NOT_FOR_VIDEOS = /toolcall|nano|lightning|[-_]\d(\.\d+)?b\b/i

// The models for one run, in the order to try them: the user's pick (or the best one), then a
// few more, because the free ones are often busy. needImages: the look check, which only works with models that can see.
export function modelsToTry(models: FreeModel[], wanted: string, needImages: boolean): FreeModel[] {
  const picked = models.find((model) => model.id === wanted)
  const others = models.filter((model) => model !== picked && !NOT_FOR_VIDEOS.test(model.id))
  return [...(picked ? [picked] : []), ...others].filter((model) => !needImages || model.images).slice(0, 6)
}

// "Qwen: Qwen3 Coder (free)" -> "Qwen3 Coder"
function shortLabel(name: unknown, id: string): string {
  const text = typeof name === 'string' && name.trim() ? name : id
  return text
    .replace(/^[^:]+:\s*/, '')
    .replace(/\s*\(free\)\s*$/i, '')
    .trim()
    .slice(0, 60)
}

function bestRank(id: string): number {
  const rank = BEST.findIndex((prefix) => id.startsWith(prefix))
  return rank === -1 ? BEST.length : rank
}

// OpenRouter's /models answer -> the free models that can use tools. The best one first, then
// by name.
export function parseOpenRouterModels(json: unknown): FreeModel[] {
  const data = (json as { data?: unknown })?.data
  if (!Array.isArray(data)) return []
  const models: FreeModel[] = []
  for (const item of data as Record<string, unknown>[]) {
    if (!item || !isFreeModelId(item.id)) continue
    const params = Array.isArray(item.supported_parameters) ? item.supported_parameters : []
    if (!params.includes('tools')) continue
    const inputs = (item.architecture as { input_modalities?: unknown } | undefined)?.input_modalities
    models.push({ id: item.id, label: shortLabel(item.name, item.id), images: Array.isArray(inputs) && inputs.includes('image') })
  }
  models.sort((a, b) => bestRank(a.id) - bestRank(b.id) || a.label.localeCompare(b.label))
  if (models.length > 0 && bestRank(models[0].id) < BEST.length) models[0] = { ...models[0], best: true }
  // best goes before images, so the object reads in the same order everywhere
  return models.map(({ id, label, best, images }) => (best ? { id, label, best, images } : { id, label, images }))
}

// Gemini's model ids -> the newest plain Flash ("gemini-2.5-flash"), or else any Flash that isn't
// for speech, pictures or live audio. Without "models/" in front, as the chat API wants it.
export function pickGeminiFlash(ids: string[]): string | undefined {
  const names = ids.map((id) => id.replace(/^models\//, '')).filter((id) => /^[\w.-]+$/.test(id))
  const version = (id: string): number => Number(/^gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0)
  const newestFirst = (a: string, b: string): number => version(b) - version(a)
  const plain = names.filter((id) => /^gemini-\d+(\.\d+)?-flash$/.test(id)).sort(newestFirst)
  if (plain.length) return plain[0]
  const other = names
    .filter((id) => /^gemini-.*flash/.test(id) && !/tts|image|live|audio|embed|lite|thinking/.test(id))
    .sort(newestFirst)
  return other[0]
}

// GET from the provider with the key. Throws FreeAiError with words for the screen.
async function getJson(provider: FreeProvider, path: string, key: string, fetchFn: typeof fetch): Promise<unknown> {
  let response: Response
  try {
    response = await fetchFn(`${baseUrlFor(provider)}${path}`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(20_000)
    })
  } catch (error) {
    throw new FreeAiError(messageForFetchError(error))
  }
  const text = await response.text().catch(() => '')
  if (!response.ok) throw new FreeAiError(messageForStatus(response.status, text))
  try {
    return JSON.parse(text)
  } catch {
    throw new FreeAiError(FREE_ERRORS.failed)
  }
}

// The free models the user can pick. OpenRouter's list is public (no key needed);
// Gemini's needs the key and gives one model: the Flash Wrenn picked.
export async function fetchFreeModels(provider: FreeProvider, key: string, fetchFn: typeof fetch = fetch): Promise<FreeModel[]> {
  if (provider === 'openrouter') return parseOpenRouterModels(await getJson(provider, '/models', '', fetchFn))
  const json = await getJson(provider, '/models', key, fetchFn)
  const data = (json as { data?: { id?: unknown }[] })?.data
  const ids = Array.isArray(data) ? data.map((item) => item?.id).filter((id): id is string => typeof id === 'string') : []
  const flash = pickGeminiFlash(ids)
  return flash ? [{ id: flash, label: 'Gemini Flash', best: true, images: true }] : []
}

// OpenRouter's key info -> the free requests left today. undefined if it doesn't say.
export function parseRequestsLeft(json: unknown): FreeRequestsLeft | undefined {
  const daily = (json as { data?: { free_model_daily_requests?: { remaining?: unknown; limit?: unknown } } })?.data?.free_model_daily_requests
  const left = daily?.remaining
  const limit = daily?.limit
  if (typeof left !== 'number' || typeof limit !== 'number' || !(limit > 0)) return undefined
  return { left: Math.max(0, Math.floor(left)), limit: Math.floor(limit) }
}

// Asking costs none of the free requests. Only OpenRouter can tell.
export async function fetchRequestsLeft(provider: FreeProvider, key: string, fetchFn: typeof fetch = fetch): Promise<FreeRequestsLeft | undefined> {
  if (provider !== 'openrouter' || !key) return undefined
  return parseRequestsLeft(await getJson(provider, '/key', key, fetchFn))
}

// Does the key work? A cheap call that needs the key and uses none of the free daily requests.
// OpenRouter: its "current key" info. Gemini: its model list.
export async function checkFreeKey(provider: FreeProvider, key: string, fetchFn: typeof fetch = fetch): Promise<void> {
  if (!key.trim()) throw new FreeAiError('Paste your key first.')
  await getJson(provider, provider === 'openrouter' ? '/key' : '/models', key.trim(), fetchFn)
}
