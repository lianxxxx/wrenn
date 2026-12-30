// Saves and loads Wrenn's settings as a small JSON file on this computer.
// File: <userData>\settings.json (on Windows: %APPDATA%\Wrenn\settings.json).
// No database, no server: just this one file.
//
// The keys (ElevenLabs, and the free AI's OpenRouter and Gemini keys) are encrypted with
// Windows' own protection (safeStorage) when it's available, so the file never holds a key as
// plain text. Never log a key.

import { app, safeStorage } from 'electron'
import { join } from 'path'

import type { AiId, Settings } from '../preload'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { saveQueue } from './saveQueue'
import { CLAUDE_FALLBACK_MODEL, DEFAULT_MODEL, isAiId, isFreeProvider, isModelFor } from '../shared/models'

// No AI saved yet: Claude, on its best model. The look check, the ideas and the watermark start on.
const DEFAULTS: Settings = {
  setupDone: false,
  voiceoverKey: '',
  ai: 'claude',
  model: DEFAULT_MODEL.claude,
  lookCheck: true,
  ideasFirst: true,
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
  otherModels?: unknown
  lookCheck?: boolean
  ideasFirst?: boolean
  watermark?: boolean
  freeProvider?: string
} & Partial<Record<KeyField | `${KeyField}Encrypted`, string>>

// Kept in memory after the first read, so we don't read the file every time
let cache: Settings | null = null
// The read that's running now, shared by everyone who asks, so a slow one can't bring back old settings
let loading: Promise<Settings> | null = null

// Keys that are saved but can't be opened right now (for example a locked Mac keychain), as they are
// in the file. Saving puts them back untouched, so changing another setting never deletes a key.
const lockedKeys = new Map<KeyField, string>()

// Saves run one after another, so two quick saves can't trip over each other
const queue = saveQueue()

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
      lockedKeys.set(field, encrypted)
      return ''
    }
  }
  const plain = file[field]
  if (typeof plain === 'string') return plain
  return ''
}

// Only models we know, each with its own AI
function knownModels(value: unknown): Partial<Record<AiId, string>> {
  const pairs = value && typeof value === 'object' ? Object.entries(value) : []
  return Object.fromEntries(pairs.filter(([ai, model]) => isAiId(ai) && isModelFor(ai, model)))
}

// Reads the file. Throws only when it's there but can't be opened right now.
async function load(): Promise<Settings> {
  const file = (await readJsonFile(settingsPath())) as SettingsFile | undefined
  // Missing or broken file: start from the defaults instead of crashing
  if (!file || typeof file !== 'object') return { ...DEFAULTS }
  // The file could be hand-edited or from an older Wrenn: an AI or model we don't know
  // falls back to the defaults, so junk never reaches a command line
  const ai: AiId = isAiId(file.ai) ? file.ai : DEFAULTS.ai
  // Someone who set up Wrenn before it saved a model was on Sonnet, and stays there
  const start = ai === 'claude' && file.setupDone === true && file.model === undefined ? CLAUDE_FALLBACK_MODEL : DEFAULT_MODEL[ai]
  return {
    setupDone: typeof file.setupDone === 'boolean' ? file.setupDone : DEFAULTS.setupDone,
    voiceoverKey: await decryptKey(file, 'voiceoverKey'),
    ai,
    model: isModelFor(ai, file.model) ? (file.model as string) : start,
    otherModels: knownModels(file.otherModels),
    // Missing in settings from before the look check: on
    lookCheck: typeof file.lookCheck === 'boolean' ? file.lookCheck : DEFAULTS.lookCheck,
    ideasFirst: typeof file.ideasFirst === 'boolean' ? file.ideasFirst : DEFAULTS.ideasFirst,
    watermark: typeof file.watermark === 'boolean' ? file.watermark : DEFAULTS.watermark,
    freeProvider: isFreeProvider(file.freeProvider) ? file.freeProvider : DEFAULTS.freeProvider,
    openrouterKey: await decryptKey(file, 'openrouterKey'),
    geminiKey: await decryptKey(file, 'geminiKey')
  }
}

async function loaded(): Promise<Settings> {
  if (cache) return cache
  loading ??= load()
    .then((settings) => (cache = settings))
    .finally(() => (loading = null))
  return loading
}

export async function getSettings(): Promise<Settings> {
  try {
    return { ...(await loaded()) }
  } catch (error) {
    // Not kept in memory: the next call tries the file again
    console.error('Could not open the settings file, using the defaults for now:', error)
    return { ...DEFAULTS }
  }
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
  if (typeof input.ideasFirst === 'boolean') clean.ideasFirst = input.ideasFirst
  if (typeof input.watermark === 'boolean') clean.watermark = input.watermark
  if (isAiId(input.ai)) clean.ai = input.ai
  if (isFreeProvider(input.freeProvider)) clean.freeProvider = input.freeProvider
  // The AI after this save: the new one if this change picks one
  const ai = clean.ai ?? current.ai
  if (isModelFor(ai, input.model)) {
    clean.model = input.model as string
  } else if (clean.ai && clean.ai !== current.ai && !isModelFor(ai, current.model)) {
    // Switched AI, and the old model belongs to the other one ("opus" can't go to ChatGPT):
    // go back to the one the user had with this AI, or start on its default model
    clean.model = current.otherModels?.[ai] ?? DEFAULT_MODEL[ai]
  }
  if (ai !== current.ai) clean.otherModels = { ...current.otherModels, [current.ai]: current.model }
  // API keys are short. A very long string is a mistake, so it's ignored.
  for (const field of KEY_FIELDS) {
    const value = input[field]
    if (typeof value === 'string' && value.length <= 500) clean[field] = value.trim()
  }
  return clean
}

async function writeSettings(settings: Settings): Promise<void> {
  const file: SettingsFile = {
    setupDone: settings.setupDone,
    ai: settings.ai,
    model: settings.model,
    otherModels: settings.otherModels,
    lookCheck: settings.lookCheck,
    ideasFirst: settings.ideasFirst,
    watermark: settings.watermark,
    freeProvider: settings.freeProvider
  }
  const canEncrypt = await safeStorage.isAsyncEncryptionAvailable()
  for (const field of KEY_FIELDS) {
    const key = settings[field]
    const locked = lockedKeys.get(field)
    if (!key && locked) file[`${field}Encrypted`] = locked
    if (!key) continue
    if (canEncrypt) {
      file[`${field}Encrypted`] = (await safeStorage.encryptStringAsync(key)).toString('base64')
    } else {
      // Fallback: this computer can't encrypt, so the key is saved as plain text
      file[field] = key
    }
  }

  await writeJsonFile(settingsPath(), file)
}

// The changes come straight from the page, so cleanChanges checks them first
export async function saveSettings(changes: unknown): Promise<Settings> {
  return queue(async () => {
    const current = await loaded().catch((error: unknown) => {
      // Saving now would write over settings (and keys) Wrenn hasn't seen
      console.error('Could not open the settings file, so nothing was saved:', error)
      throw new Error("Wrenn couldn't open your settings file, so nothing was saved. Close Wrenn, open it again, then try again.")
    })
    const clean = cleanChanges(changes, current)
    // The user typed a new key, or removed it: the old one can go
    for (const field of KEY_FIELDS) if (clean[field] !== undefined) lockedKeys.delete(field)
    const next: Settings = { ...current, ...clean }
    await writeSettings(next)
    cache = next
    return { ...next }
  })
}
