// Saves and loads Wrenn's settings as a small JSON file on this computer.
// File: <userData>\settings.json (on Windows: %APPDATA%\Wrenn\settings.json).
// No database, no server: just this one file.
//
// The keys (ElevenLabs, and the free AI's OpenRouter and Gemini keys) are encrypted with
// Windows' own protection (safeStorage) when it's available, so the file never holds a key as
// plain text. Never log a key.

import { app, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'

import type { AiId, Settings } from '../preload'
import { DEFAULT_MODEL, isAiId, isFreeProvider, isModelFor } from '../shared/models'

// No AI saved yet: Claude, on its middle model. The look check and the watermark start on.
const DEFAULTS: Settings = {
  setupDone: false,
  voiceoverKey: '',
  ai: 'claude',
  model: DEFAULT_MODEL.claude,
  lookCheck: true,
  watermark: true,
  freeProvider: 'openrouter',
  openrouterKey: '',
  geminiKey: ''
}

// The settings that hold a key. Each one is saved encrypted under "<name>Encrypted".
const KEY_FIELDS = ['voiceoverKey', 'openrouterKey', 'geminiKey'] as const
type KeyField = (typeof KEY_FIELDS)[number]

// What actually goes into the file. Each key is in one of its two fields, never both:
//   <name>Encrypted  base64 of the encrypted key (the normal case)
//   <name>           plain key, only when encryption isn't available on this computer
type SettingsFile = {
  setupDone?: boolean
  ai?: string
  model?: string
  lookCheck?: boolean
  watermark?: boolean
  freeProvider?: string
} & Partial<Record<KeyField | `${KeyField}Encrypted`, string>>

// Kept in memory after the first read, so we don't read the file every time
let cache: Settings | null = null

// Saves run one after another, so two quick saves can't trip over each other
let saveQueue: Promise<unknown> = Promise.resolve()

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

// Turns a key back into plain text. Returns '' if it can't (for example the file
// was copied from another computer, where the encryption doesn't match).
// Uses the async version: Electron is removing the old one. It still opens keys saved the old way.
async function decryptKey(file: SettingsFile, field: KeyField): Promise<string> {
  const encrypted = file[`${field}Encrypted`]
  if (typeof encrypted === 'string' && encrypted) {
    try {
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64'))
      return result
    } catch {
      return ''
    }
  }
  const plain = file[field]
  if (typeof plain === 'string') return plain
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
        voiceoverKey: await decryptKey(file, 'voiceoverKey'),
        ai,
        model: isModelFor(ai, file.model) ? (file.model as string) : DEFAULT_MODEL[ai],
        // Missing in settings from before the look check: on
        lookCheck: typeof file.lookCheck === 'boolean' ? file.lookCheck : DEFAULTS.lookCheck,
        watermark: typeof file.watermark === 'boolean' ? file.watermark : DEFAULTS.watermark,
        freeProvider: isFreeProvider(file.freeProvider) ? file.freeProvider : DEFAULTS.freeProvider,
        openrouterKey: await decryptKey(file, 'openrouterKey'),
        geminiKey: await decryptKey(file, 'geminiKey')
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
  if (isFreeProvider(input.freeProvider)) clean.freeProvider = input.freeProvider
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
  for (const field of KEY_FIELDS) {
    const value = input[field]
    if (typeof value === 'string' && value.length <= 500) clean[field] = value.trim()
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
    watermark: settings.watermark,
    freeProvider: settings.freeProvider
  }
  const canEncrypt = await safeStorage.isAsyncEncryptionAvailable()
  for (const field of KEY_FIELDS) {
    const key = settings[field]
    if (!key) continue
    if (canEncrypt) {
      file[`${field}Encrypted`] = (await safeStorage.encryptStringAsync(key)).toString('base64')
    } else {
      // Fallback: this computer can't encrypt, so the key is saved as plain text
      file[field] = key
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
