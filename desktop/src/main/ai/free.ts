// The free AI helper: a free model from OpenRouter or Google Gemini, with the user's own free key.
// Same jobs as claude.ts and codex.ts, but there is nothing to install or sign in to: "set up"
// means a key is saved. A video job runs the small agent loop in free/loop.ts inside Wrenn.
// The key is read from settings (encrypted on disk), only sent to the provider, never logged.

import { shell } from 'electron'

import type { AiStatus, FreeModel, FreeProvider, FreeRequestsLeft, InstallResult } from '../../preload'
import { getSettings } from '../settings'
import { FREE_ERRORS, FreeAiError } from './free/errors'
import { runFreeAgent, type FreeAgentModel } from './free/loop'
import { baseUrlFor, checkFreeKey, fetchFreeModels, fetchRequestsLeft, modelsToTry } from './free/providers'
import { checkFreeScene } from './free/sceneCheck'
import type { AiHelper, AiRun, AiRunEnd, AiRunOptions } from './types'

// Model calls per run: one video fits in the free daily limit a few times over (see the spec).
// The look check gets fewer: it only fixes a few things.
const MAX_CALLS = 12
const REVIEW_MAX_CALLS = 6

// The video is already made when the look check runs, so it only waits a little for a free spot.
// Then Wrenn makes the MP4 from the first version.
const REVIEW_MAX_BUSY_MS = 45_000
// And one slow model can't hold up the finished video for minutes
const REVIEW_CALL_TIMEOUT_MS = 90_000

// Where people get a free key ("Get a free key" opens this)
export const KEY_PAGES: Record<FreeProvider, string> = {
  openrouter: 'https://openrouter.ai/settings/keys',
  gemini: 'https://aistudio.google.com/apikey'
}

// The model lists change rarely: keep each one for 10 minutes instead of asking on every video
const LIST_KEEP_MS = 10 * 60 * 1000
const lists = new Map<FreeProvider, { at: number; key: string; models: FreeModel[] }>()

export async function freeModels(provider: FreeProvider, key: string): Promise<FreeModel[]> {
  const kept = lists.get(provider)
  if (kept && kept.key === key && Date.now() - kept.at < LIST_KEEP_MS) return kept.models
  const models = await fetchFreeModels(provider, key)
  if (models.length) lists.set(provider, { at: Date.now(), key, models })
  return models
}

async function savedKey(): Promise<{ provider: FreeProvider; key: string }> {
  const settings = await getSettings()
  const provider = settings.freeProvider
  return { provider, key: provider === 'gemini' ? settings.geminiKey : settings.openrouterKey }
}

// The models to use, in the order to try them. wanted: from Settings, '' means "pick for me" (the
// best one first). A model OpenRouter no longer has falls back to the best one too.
async function pickModels(provider: FreeProvider, key: string, wanted: string, needImages: boolean): Promise<FreeModel[]> {
  let models: FreeModel[]
  try {
    models = await freeModels(provider, key)
  } catch (error) {
    // Can't get the list: a model the user picked can still be tried (pictures off, to be safe)
    if (provider === 'openrouter' && wanted) return [{ id: wanted, label: wanted, images: false }]
    throw error
  }
  const picked = modelsToTry(models, wanted, needImages)
  if (!picked.length) throw new FreeAiError(FREE_ERRORS.noModel)
  return picked
}

// The user's other free service, when its key is saved too: used when every model of the picked
// one is busy, or when today's limit is used up. No key, or no list right now: no backup.
async function backupModels(provider: FreeProvider, needImages: boolean): Promise<FreeAgentModel[]> {
  const settings = await getSettings()
  const other: FreeProvider = provider === 'gemini' ? 'openrouter' : 'gemini'
  const key = other === 'gemini' ? settings.geminiKey : settings.openrouterKey
  if (!key) return []
  try {
    const via = { baseUrl: baseUrlFor(other), key }
    return (await pickModels(other, key, '', needImages)).map((model) => ({ ...model, via }))
  } catch {
    return []
  }
}

// Does this key work? '' if it does, or words for the screen. The key is only sent to the provider.
export async function checkKey(provider: FreeProvider, key: string): Promise<string> {
  try {
    await checkFreeKey(provider, key)
    return ''
  } catch (error) {
    return error instanceof FreeAiError ? error.message : FREE_ERRORS.failed
  }
}

// The free requests left today with the saved key. undefined when the service doesn't say.
export async function requestsLeft(): Promise<FreeRequestsLeft | undefined> {
  const { provider, key } = await savedKey()
  try {
    return await fetchRequestsLeft(provider, key)
  } catch {
    return undefined
  }
}

async function findFree(): Promise<string | null> {
  const { provider, key } = await savedKey()
  return key ? provider : null
}

// Nothing to install: "installed" is always yes, "signed in" means a key is saved
async function checkFree(): Promise<AiStatus> {
  const { key } = await savedKey()
  return { installed: true, signedIn: Boolean(key) }
}

async function installFree(): Promise<InstallResult> {
  return { ok: true }
}

// "Sign in" for the free AI: open the page where people make a free key
async function openKeyPage(): Promise<void> {
  const { provider } = await savedKey()
  await shell.openExternal(KEY_PAGES[provider])
}

function start(_exe: string, options: AiRunOptions): AiRun {
  const abort = new AbortController()
  let running = true
  const ended = (async (): Promise<AiRunEnd> => {
    try {
      const { provider, key } = await savedKey()
      if (!key) return { code: 1, log: 'no key', message: FREE_ERRORS.badKey }
      const models: FreeAgentModel[] = [
        ...(await pickModels(provider, key, options.model, options.review)),
        ...(await backupModels(provider, options.review))
      ]
      const result = await runFreeAgent({
        baseUrl: baseUrlFor(provider),
        key,
        models,
        dir: options.dir,
        review: options.review,
        maxCalls: options.review ? REVIEW_MAX_CALLS : MAX_CALLS,
        maxBusyMs: options.review ? REVIEW_MAX_BUSY_MS : undefined,
        callTimeoutMs: options.review ? REVIEW_CALL_TIMEOUT_MS : undefined,
        onActivity: options.onActivity,
        signal: abort.signal,
        log: (line) => console.log(`Free AI: ${line}`),
        checkScene: () => checkFreeScene(options.dir, abort.signal)
      })
      if (result.ok) return { code: 0, log: '' }
      // The words come from errors.ts, never from the provider, so they're safe to log
      return { code: 1, log: `${provider} ${models.map((model) => model.id).join(', ')}: ${result.message}`, message: result.message }
    } catch (error) {
      const message = error instanceof FreeAiError ? error.message : FREE_ERRORS.failed
      return { code: 1, log: message, message }
    } finally {
      running = false
    }
  })()
  return { ended, isRunning: () => running, stop: () => abort.abort() }
}

// The look check needs a model that can see the stills. It doesn't have to be the one that made
// the video: any good free model with eyes will do.
async function lookCheckWorks(model: string): Promise<boolean> {
  try {
    const { provider, key } = await savedKey()
    return (await pickModels(provider, key, model, true)).length > 0
  } catch {
    return false
  }
}

export const free: AiHelper = {
  id: 'free',
  name: 'Free AI',
  toolName: 'Free AI',
  find: findFree,
  check: checkFree,
  install: installFree,
  openSignIn: openKeyPage,
  // The free AI doesn't print lines: free/loop.ts tells the screen what it's doing directly
  activity: () => undefined,
  start,
  lookCheckWorks,
  stoppedMessage: 'The free AI stopped before your video was ready. Try again, or pick another free model in Settings.'
}
