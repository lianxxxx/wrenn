import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { FreeAiSetup } from '../components/FreeAiSetup'
import { ScreenTitle } from '../components/ScreenTitle'
import { CheckIcon, Spinner } from '../components/Spinner'
import { TextField } from '../components/TextField'
import { Toggle } from '../components/Toggle'
import type { AiId, FreeModel, FreeProvider, Settings as SettingsData } from '../../../preload'
import { MODELS } from '../../../shared/models'
import { AI_COPY, API_KEY_NOTE, NO_SANDBOX_NOTE } from '../aiCopy'
import { keyWarning } from '../elevenlabsKey'
import { RECHECK_MS, SIGN_IN_ERROR, SIGN_IN_NOTE, WAITING_NOTE } from './Setup'

type Props = {
  // Which AI makes the videos, and its model. Both save right away when changed.
  ai: AiId
  model: string
  onChangeAi: (ai: AiId) => Promise<void>
  onChangeModel: (model: string) => Promise<void>
  // Look check: the AI looks at stills of its video and fixes what looks bad. Saves right away.
  lookCheck: boolean
  onChangeLookCheck: (lookCheck: boolean) => Promise<void>
  watermark: boolean
  onChangeWatermark: (watermark: boolean) => Promise<void>
  voiceoverKey: string
  // Saves the key to the settings file. Resolves when it's saved.
  onSaveKey: (key: string) => Promise<void>
  // Where videos go, e.g. C:\Users\Lian\Videos\Wrenn
  outputFolder: string
  // The free AI's service and saved keys, and a save for them (right away)
  freeProvider: FreeProvider
  openrouterKey: string
  geminiKey: string
  onSaveFree: (changes: Partial<SettingsData>) => Promise<void>
}

type Theme = 'light' | 'dark'

// Light is the default. The choice is saved so it sticks next time (see theme.ts).
function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem('theme', theme)
  } catch {
    // Storage can be blocked; the switch still works until Wrenn closes
  }
}

export function Settings({
  ai,
  model,
  onChangeAi,
  onChangeModel,
  lookCheck,
  onChangeLookCheck,
  watermark,
  onChangeWatermark,
  voiceoverKey,
  onSaveKey,
  outputFolder,
  freeProvider,
  openrouterKey,
  geminiKey,
  onSaveFree
}: Props) {
  const [theme, setTheme] = useState<Theme>(
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )
  // The key being typed. It saves when you click away from the box.
  const [key, setKey] = useState(voiceoverKey)
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')
  // Saving the AI pick failed: say so instead of snapping back without a word
  const [aiError, setAiError] = useState(false)
  const [lookError, setLookError] = useState(false)
  const [markError, setMarkError] = useState(false)

  async function saveKey() {
    if (key === voiceoverKey) return
    try {
      await onSaveKey(key)
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }

  return (
    <div className="mx-auto w-full max-w-[672px]">
      <ScreenTitle title="Settings" />

      <div className="flex flex-col gap-xl">
        <div className="flex flex-col gap-md">
          <ChoiceGroup<AiId>
            legend="Which AI makes your videos"
            name="ai"
            value={ai}
            onChange={(next) => {
              setAiError(false)
              void onChangeAi(next).catch(() => setAiError(true))
            }}
            options={[
              { id: 'claude', name: AI_COPY.claude.name },
              { id: 'codex', name: AI_COPY.codex.name },
              { id: 'free', name: AI_COPY.free.name }
            ]}
          />
          {aiError && (
            <p role="alert" className="text-[0.8125rem] font-semibold text-error">
              Couldn't save. Try again.
            </p>
          )}
          {ai === 'free' ? (
            <FreeAiSetup
              provider={freeProvider}
              openrouterKey={openrouterKey}
              geminiKey={geminiKey}
              onSave={onSaveFree}
            />
          ) : (
            // key: a fresh status card for each AI, so the old one's answer never shows for the new one
            <AiCheck key={ai} ai={ai} />
          )}
        </div>

        {ai === 'free' ? (
          // key: a fresh list when the service changes
          <FreeModelPicker key={freeProvider} provider={freeProvider} model={model} onChange={onChangeModel} />
        ) : (
          <ModelPicker ai={ai} model={model} onChange={onChangeModel} />
        )}

        {/* The two switches as one group, like the ones on Edit my video */}
        <div>
          <div className="divide-y-2 divide-line">
            <Toggle
              label="Check the look before rendering"
              hint="The AI looks at a few stills of your video and fixes what looks off. Turn it off for faster videos and fewer AI calls."
              checked={lookCheck}
              onChange={(next) => {
                setLookError(false)
                void onChangeLookCheck(next).catch(() => setLookError(true))
              }}
            />
            <Toggle
              label="Show the Wrenn watermark"
              hint="A small Wrenn watermark on the last second of your videos. It helps other people find Wrenn."
              checked={watermark}
              onChange={(next) => {
                setMarkError(false)
                void onChangeWatermark(next).catch(() => setMarkError(true))
              }}
            />
          </div>
          {(lookError || markError) && (
            <p role="alert" className="text-[0.8125rem] font-semibold text-error">
              Couldn't save. Try again.
            </p>
          )}
        </div>

        <div>
          <TextField
            label="ElevenLabs key (optional)"
            hint="Lets ElevenLabs make a new song or read an AI voiceover for your videos. Your key stays on this computer and saves when you click away."
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste your key here"
            warning={keyWarning(key)}
            value={key}
            onChange={(e) => {
              setKey(e.target.value)
              setSaveState('idle')
            }}
            onBlur={saveKey}
          />
          <p className="mt-xs min-h-[1.25rem] text-[0.8125rem] font-semibold text-navy-body" aria-live="polite">
            {saveState === 'saved' ? 'Saved' : saveState === 'error' ? "Couldn't save. Try again." : ''}
          </p>
        </div>

        <div>
          <div className="text-[0.9375rem] font-semibold text-navy">Save videos to</div>
          <div className="mt-sm flex items-center gap-md">
            <p className="min-w-0 flex-1 truncate rounded-sm border-2 border-line bg-card px-md py-[10px] text-navy">
              {outputFolder}
            </p>
            {/* A folder picker comes later */}
            <Button variant="ghost" disabled aria-describedby="change-folder-hint">
              Change
            </Button>
          </div>
          <p id="change-folder-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body">
            Picking another folder is coming soon.
          </p>
        </div>

        <ChoiceGroup
          legend="Look"
          name="theme"
          columns="grid-cols-2"
          value={theme}
          onChange={(next) => {
            setTheme(next)
            applyTheme(next)
          }}
          options={[
            { id: 'light', name: 'Light' },
            { id: 'dark', name: 'Dark' }
          ]}
        />
      </div>
    </div>
  )
}

// The models for the picked AI, one per row. The best one says "Best videos".
function ModelPicker({ ai, model, onChange }: { ai: AiId; model: string; onChange: (model: string) => Promise<void> }) {
  // Shown when saving the pick fails, so it doesn't just snap back without a word
  const [error, setError] = useState(false)
  return (
    <fieldset aria-describedby="model-hint">
      <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Model</legend>
      <div className="flex flex-col gap-sm">
        {MODELS[ai].map((option) => (
          <label
            key={option.id}
            className={`flex cursor-pointer items-center gap-md rounded-sm border-2 px-md py-[10px] transition-colors duration-150 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${model === option.id ? 'border-navy bg-sky-soft dark:bg-teal/25' : 'border-line bg-card hover:border-navy/25'}`}
          >
            <input
              type="radio"
              name="model"
              value={option.id}
              checked={model === option.id}
              onChange={() => {
                setError(false)
                void onChange(option.id).catch(() => setError(true))
              }}
              className="size-4 accent-navy focus-visible:outline-none"
            />
            <span className="flex flex-1 flex-wrap items-center gap-sm text-navy">
              <span className="font-semibold">{option.label}</span>
              {option.best && (
                <span className="rounded-pill border-2 border-ink bg-lemon px-sm text-[0.8125rem] font-semibold text-ink">
                  Best videos
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <p id="model-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body">
        Better models make better videos but use up your plan's limit faster.
      </p>
      {error && (
        <p role="alert" className="mt-xs text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
    </fieldset>
  )
}

// The free models. OpenRouter's come from its own list (they change often): "Pick for me" uses
// the best one it has. Gemini has one: its newest free Flash model, picked by Wrenn.
// How many free models show before "Show all" (Pick for me counts as one)
const SHORT_LIST = 6

function FreeModelPicker({
  provider,
  model,
  onChange
}: {
  provider: FreeProvider
  model: string
  onChange: (model: string) => Promise<void>
}) {
  // null while loading
  const [models, setModels] = useState<FreeModel[] | null>(null)
  const [error, setError] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let alive = true
    window.api
      .freeModels(provider)
      .catch((): FreeModel[] => [])
      .then((list) => {
        if (alive) setModels(list)
      })
    return () => {
      alive = false
    }
  }, [provider])

  if (provider === 'gemini') {
    return (
      <div>
        <div className="text-[0.9375rem] font-semibold text-navy">Model</div>
        <p className="mt-xs text-[0.9375rem] text-navy-body">
          Wrenn uses Google's newest free Flash model. The look check works with it.
        </p>
      </div>
    )
  }

  const all: { id: string; label: string; best?: boolean; images?: boolean }[] = [
    { id: '', label: 'Pick for me' },
    ...(models ?? [])
  ]
  // A long list of free models would fill the page: show the first few, plus the picked one
  const options = showAll ? all : all.filter((option, i) => i < SHORT_LIST || option.id === model)
  return (
    <fieldset aria-describedby="free-model-hint">
      <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Model</legend>
      <div className="flex flex-col gap-sm">
        {options.map((option) => (
          <label
            key={option.id || 'auto'}
            className={`flex cursor-pointer items-center gap-md rounded-sm border-2 px-md py-[10px] transition-colors duration-150 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${model === option.id ? 'border-navy bg-sky-soft dark:bg-teal/25' : 'border-line bg-card hover:border-navy/25'}`}
          >
            <input
              type="radio"
              name="model"
              value={option.id}
              checked={model === option.id}
              onChange={() => {
                setError(false)
                void onChange(option.id).catch(() => setError(true))
              }}
              className="size-4 accent-navy focus-visible:outline-none"
            />
            <span className="flex flex-1 flex-wrap items-center gap-sm text-navy">
              <span className="font-semibold">{option.label}</span>
              {option.best && (
                <span className="rounded-pill border-2 border-ink bg-lemon px-sm text-[0.8125rem] font-semibold text-ink">
                  Best videos
                </span>
              )}
              {option.images && (
                <span className="rounded-pill border-2 border-line px-sm text-[0.8125rem] font-semibold text-navy-body">
                  Sees pictures
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      {all.length > SHORT_LIST && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
          className="mt-sm cursor-pointer text-[0.9375rem] font-semibold text-navy underline underline-offset-4 hover:text-teal"
        >
          {showAll ? 'Show fewer' : `Show all ${all.length - 1} free models`}
        </button>
      )}
      <p id="free-model-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body" aria-live="polite">
        {models === null
          ? 'Loading the free models...'
          : models.length === 0
            ? "Couldn't load the free models right now. Wrenn picks one for you."
            : 'The look check only runs with models that can see pictures.'}
      </p>
      {error && (
        <p role="alert" className="mt-xs text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
    </fieldset>
  )
}

// The picked AI's status, the same check the setup screen uses (main/ai/).
//   checking   -> asking the computer
//   ready      -> installed and signed in
//   missing    -> not installed (or it stopped working)
//   installing -> the maker's installer runs hidden in the background
//   signed-out -> installed, but needs a new sign-in
//   waiting    -> the sign-in window is open, Wrenn checks until it's done
//   no-sandbox -> ChatGPT only: its safety sandbox doesn't work here, so Wrenn won't use it
type AiState = 'checking' | 'ready' | 'missing' | 'installing' | 'signed-out' | 'waiting' | 'no-sandbox'

function AiCheck({ ai }: { ai: AiId }) {
  const copy = AI_COPY[ai]
  const [state, setState] = useState<AiState>('checking')
  const [version, setVersion] = useState<string>()
  const [apiKey, setApiKey] = useState(false)
  // Plain words for why the last install didn't work, or ''
  const [installError, setInstallError] = useState('')
  const [signInError, setSignInError] = useState(false)
  // Each check gets a number, so an old, slow answer can't overwrite a newer one
  const latestCheck = useRef(0)

  const check = useCallback(async (waitingForSignIn = false) => {
    const id = ++latestCheck.current
    let result
    try {
      result = await window.api.checkAi(ai)
    } catch {
      result = { installed: false, signedIn: false }
    }
    if (id !== latestCheck.current) return
    setVersion(result.version)
    setApiKey(result.apiKey === true)
    if (!result.installed) setState('missing')
    else if (!result.signedIn) setState(waitingForSignIn ? 'waiting' : 'signed-out')
    else if (result.sandboxMissing) setState('no-sandbox')
    else setState('ready')
  }, [ai])

  // Check once when Settings opens
  useEffect(() => {
    check()
  }, [check])

  // While the sign-in window is open, check again every few seconds
  useEffect(() => {
    if (state !== 'waiting') return
    const timer = window.setInterval(() => check(true), RECHECK_MS)
    return () => window.clearInterval(timer)
  }, [state, check])

  async function signIn() {
    setState('waiting')
    setSignInError(false)
    try {
      await window.api.openAiSignIn(ai)
    } catch {
      setSignInError(true)
      setState('signed-out')
    }
  }

  async function install() {
    // Throw away any check still on its way, so it can't flip this back to "missing"
    latestCheck.current++
    setInstallError('')
    setState('installing')
    let result
    try {
      result = await window.api.installAi(ai)
    } catch {
      result = { ok: false as const, message: copy.installError }
    }
    if (!result.ok) {
      setInstallError(result.message)
      setState('missing')
      return
    }
    // Installed: check again, which moves on to signing in
    check()
  }

  const text = {
    checking: 'Checking...',
    ready: `Ready${version ? ` (version ${version})` : ''}. Wrenn uses it to build your videos.${apiKey ? ` ${API_KEY_NOTE}` : ''}`,
    missing: "Not installed. Wrenn can't make videos without it.",
    installing: copy.installing,
    'signed-out': `You need to sign in to ${copy.name}. ${SIGN_IN_NOTE}`,
    waiting: WAITING_NOTE,
    'no-sandbox': NO_SANDBOX_NOTE
  }[state]

  return (
    <div>
      <div className="text-[0.9375rem] font-semibold text-navy">{copy.tool}</div>
      <div className="mt-sm flex items-center gap-md rounded-sm border-2 border-line bg-card px-md py-[10px]" aria-live="polite">
        <span className="flex size-8 shrink-0 items-center justify-center">
          {state === 'checking' || state === 'installing' || state === 'waiting' ? (
            <Spinner className="size-6" />
          ) : state === 'ready' ? (
            <span className="flex size-7 items-center justify-center rounded-full bg-lime text-ink" aria-hidden>
              <CheckIcon className="size-4" />
            </span>
          ) : (
            // The "!" means it's not just the color that says something needs doing
            <span className="flex size-7 items-center justify-center rounded-full bg-orange text-[0.8125rem] leading-none font-bold text-ink" aria-hidden>
              !
            </span>
          )}
        </span>
        <p className="min-w-0 flex-1 text-navy">{text}</p>
      </div>

      {state === 'missing' && (
        <>
          <div className="mt-sm flex flex-wrap items-center gap-md">
            <Button onClick={install}>Install {copy.tool}</Button>
            <Button variant="ghost" onClick={() => check()}>
              Check again
            </Button>
          </div>
          {installError && (
            <div className="mt-sm rounded-sm border-2 border-red bg-card px-md py-sm">
              <p className="font-semibold text-navy" role="alert">
                {installError}
              </p>
              <a
                href={copy.guideUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-xs inline-block text-[0.9375rem] font-semibold text-navy underline"
              >
                Open the install guide
              </a>
            </div>
          )}
        </>
      )}
      {state === 'signed-out' && (
        <div className="mt-sm flex flex-wrap items-center gap-md">
          <Button onClick={signIn}>Sign in</Button>
          <Button variant="ghost" onClick={() => check()}>
            Check again
          </Button>
        </div>
      )}
      {state === 'signed-out' && signInError && (
        <p role="alert" className="mt-sm text-[0.9375rem] font-semibold text-error">
          {SIGN_IN_ERROR}
        </p>
      )}
      {state === 'waiting' && (
        <div className="mt-sm">
          <Button variant="ghost" onClick={signIn}>
            Open sign-in again
          </Button>
        </div>
      )}
    </div>
  )
}
