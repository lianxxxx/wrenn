// Saves and loads Wrenn's settings as a small JSON file on this computer.
// File: <userData>\settings.json (on Windows: %APPDATA%\Wrenn\settings.json).
// No database, no server: just this one file.
//
// The ElevenLabs key is encrypted with Windows' own protection (safeStorage) when it's
// available, so the file never holds the key as plain text. Never log the key.

import { app, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'

import type { AiId, Settings } from '../preload'
import { DEFAULT_MODEL, isAiId, isModelFor } from '../shared/models'

// No AI saved yet: Claude, on its middle model. The look check and the watermark start on.
const DEFAULTS: Settings = {
  setupDone: false,
  voiceoverKey: '',
  ai: 'claude',
  model: DEFAULT_MODEL.claude,
  lookCheck: true,
  watermark: true
}

// What actually goes into the file. The key is in one of the two key fields, never both.
type SettingsFile = {
  setupDone?: boolean
  ai?: string
  model?: string
  lookCheck?: boolean
  watermark?: boolean
  // base64 of the encrypted key (the normal case)
  voiceoverKeyEncrypted?: string
  // plain key, only when encryption isn't available on this computer
  voiceoverKey?: string
}

// Kept in memory after the first read, so we don't read the file every time
let cache: Settings | null = null

// Saves run one after another, so two quick saves can't trip over each other
let saveQueue: Promise<unknown> = Promise.resolve()

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

// Turns the key back into plain text. Returns '' if it can't (for example the file
// was copied from another computer, where the encryption doesn't match).
// Uses the async version: Electron is removing the old one. It still opens keys saved the old way.
async function decryptKey(file: SettingsFile): Promise<string> {
  if (typeof file.voiceoverKeyEncrypted === 'string' && file.voiceoverKeyEncrypted) {
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(file.voiceoverKeyEncrypted, 'base64'))
      return result
    } catch {
      return ''
    }
  }
  if (typeof file.voiceoverKey === 'string') return file.voiceoverKey
  return ''
}

export async function getSettings(): Promise<Settings> {
  if (cache) return { ...cache }

  let settings: Settings = { ...DEFAULTS }
  try {
    const text = await fs.readFile(settingsPath(), 'utf8')
    const file = JSON.parse(text) as SettingsFile
    if (file && typeof file === 'object') {
      // The file could be hand-edited or from an older Wrenn: an AI or model we don't know
      // falls back to the defaults, so junk never reaches a command line
      const ai: AiId = isAiId(file.ai) ? file.ai : DEFAULTS.ai
      settings = {
        setupDone: typeof file.setupDone === 'boolean' ? file.setupDone : DEFAULTS.setupDone,
        voiceoverKey: await decryptKey(file),
        ai,
        model: isModelFor(ai, file.model) ? (file.model as string) : DEFAULT_MODEL[ai],
        // Missing in settings from before the look check: on
        lookCheck: typeof file.lookCheck === 'boolean' ? file.lookCheck : DEFAULTS.lookCheck,
        watermark: typeof file.watermark === 'boolean' ? file.watermark : DEFAULTS.watermark
      }
    }
  } catch {
    // Missing or broken file: start from the defaults instead of crashing
  }

  cache = settings
  return { ...settings }
}

// Only keeps keys we know, with the right type. The changes come from the page,
// so anything else is ignored.
// current: the settings before this save, so a model is checked against the AI it will go with.
function cleanChanges(changes: unknown, current: Settings): Partial<Settings> {
  const clean: Partial<Settings> = {}
  if (!changes || typeof changes !== 'object') return clean
  const input = changes as Record<string, unknown>
  if (typeof input.setupDone === 'boolean') clean.setupDone = input.setupDone
  if (typeof input.lookCheck === 'boolean') clean.lookCheck = input.lookCheck
  if (typeof input.watermark === 'boolean') clean.watermark = input.watermark
  if (isAiId(input.ai)) clean.ai = input.ai
  // The AI after this save: the new one if this change picks one
  const ai = clean.ai ?? current.ai
  if (isModelFor(ai, input.model)) {
    clean.model = input.model as string
  } else if (clean.ai && clean.ai !== current.ai && !isModelFor(ai, current.model)) {
    // Switched AI, and the old model belongs to the other one ("opus" can't go to ChatGPT):
    // start the new AI on its default model
    clean.model = DEFAULT_MODEL[ai]
  }
  // API keys are short. A very long string is a mistake, so it's ignored.
  if (typeof input.voiceoverKey === 'string' && input.voiceoverKey.length <= 500) {
    clean.voiceoverKey = input.voiceoverKey.trim()
  }
  return clean
}

// Writes the file safely: first to a temp file, then swaps it in. If the app closes
// halfway, the old settings file is still whole.
async function writeFile(settings: Settings): Promise<void> {
  const file: SettingsFile = {
    setupDone: settings.setupDone,
    ai: settings.ai,
    model: settings.model,
    lookCheck: settings.lookCheck,
    watermark: settings.watermark
  }
  if (settings.voiceoverKey) {
    if (await safeStorage.isAsyncEncryptionAvailable()) {
      file.voiceoverKeyEncrypted = (await safeStorage.encryptStringAsync(settings.voiceoverKey)).toString('base64')
    } else {
      // Fallback: this computer can't encrypt, so the key is saved as plain text
      file.voiceoverKey = settings.voiceoverKey
    }
  }

  const target = settingsPath()
  const temp = `${target}.tmp`
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(temp, JSON.stringify(file, null, 2), 'utf8')
  await fs.rename(temp, target)
}

// The changes come straight from the page, so cleanChanges checks them first
export async function saveSettings(changes: unknown): Promise<Settings> {
  const run = async (): Promise<Settings> => {
    const current = await getSettings()
    const next: Settings = { ...current, ...cleanChanges(changes, current) }
    await writeFile(next)
    cache = next
    return { ...next }
  }
  const result = saveQueue.then(run, run)
  // Keep the queue going even if this save fails
  saveQueue = result.catch(() => undefined)
  return result
}
