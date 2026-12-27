import { useEffect, useRef, useState } from 'react'
import type { FreeProvider, FreeRequestsLeft, Settings } from '../../../preload'
import { FREE_PROVIDER_COPY, FREE_WARNING } from '../aiCopy'
import { Button } from './Button'
import { ChoiceGroup } from './ChoiceGroup'
import { CheckIcon, Spinner } from './Spinner'
import { TextField } from './TextField'

type Props = {
  provider: FreeProvider
  // The saved keys. A key is only saved after "Check key" says it works.
  openrouterKey: string
  geminiKey: string
  // Saves right away
  onSave: (changes: Partial<Settings>) => Promise<void>
}

//   idle     -> nothing checked yet in this visit
//   checking -> asking the service if the key works
//   works    -> it works, and it's saved
//   error    -> message says why not
type KeyState = 'idle' | 'checking' | 'works' | 'error'

// Setting up the free AI, the same on the Setup and Settings screens: pick OpenRouter or Gemini,
// get a free key, paste it, "Check key". One column, top to bottom.
export function FreeAiSetup({ provider, openrouterKey, geminiKey, onSave }: Props) {
  const savedKey = provider === 'gemini' ? geminiKey : openrouterKey
  const copy = FREE_PROVIDER_COPY[provider]
  // What's in the box. Starts with the saved key, and swaps when the service changes.
  const [draft, setDraft] = useState(savedKey)
  const [state, setState] = useState<KeyState>('idle')
  const [message, setMessage] = useState('')
  const keyBox = useRef<HTMLInputElement>(null)

  // OpenRouter says how many free requests are left today. Asked again when the key changes.
  const [requests, setRequests] = useState<FreeRequestsLeft>()
  useEffect(() => {
    let alive = true
    if (savedKey)
      window.api
        .freeRequestsLeft()
        .catch(() => undefined)
        .then((left) => {
          if (alive) setRequests(left)
        })
    return () => {
      alive = false
      setRequests(undefined)
    }
  }, [provider, savedKey])

  async function pickProvider(next: FreeProvider) {
    if (next === provider) return
    setState('idle')
    setMessage('')
    setDraft(next === 'gemini' ? geminiKey : openrouterKey)
    try {
      await onSave({ freeProvider: next })
    } catch {
      setState('error')
      setMessage("Couldn't save. Try again.")
    }
  }

  // The key goes to the main process, which sends it only to the service, then saves it
  async function checkKey() {
    if (state === 'checking') return
    const key = draft.trim()
    if (!key) {
      setState('error')
      setMessage('Paste your key first.')
      return
    }
    setState('checking')
    setMessage('')
    let problem: string
    try {
      problem = await window.api.checkFreeKey(provider, key)
    } catch {
      problem = "Wrenn couldn't check your key. Try again."
    }
    if (problem) {
      setState('error')
      setMessage(problem)
      return
    }
    try {
      await onSave(provider === 'gemini' ? { geminiKey: key } : { openrouterKey: key })
      setState('works')
    } catch {
      setState('error')
      setMessage("Your key works, but Wrenn couldn't save it. Try again.")
    }
  }

  async function removeKey() {
    if (state === 'checking') return
    try {
      await onSave(provider === 'gemini' ? { geminiKey: '' } : { openrouterKey: '' })
      setDraft('')
      // The Remove key button goes away now: keep keyboard focus here, in the empty box
      keyBox.current?.focus()
      setState('idle')
      setMessage('')
    } catch {
      setState('error')
      setMessage("Couldn't save. Try again.")
    }
  }

  const status =
    state === 'checking'
      ? 'Checking your key...'
      : state === 'works'
        ? 'Your key works.'
        : state === 'error'
          ? message
          : savedKey
            ? 'Key saved.'
            : ''

  return (
    <div className="flex flex-col gap-lg">
      <p className="rounded-sm border-2 border-orange bg-card px-md py-sm text-[0.9375rem] font-medium text-navy">
        {FREE_WARNING}
      </p>

      <ChoiceGroup<FreeProvider>
        legend="Free AI from"
        name="free-provider"
        columns="grid-cols-2"
        value={provider}
        onChange={(next) => void pickProvider(next)}
        options={[
          { id: 'openrouter', name: FREE_PROVIDER_COPY.openrouter.name, hint: FREE_PROVIDER_COPY.openrouter.hint },
          { id: 'gemini', name: FREE_PROVIDER_COPY.gemini.name, hint: FREE_PROVIDER_COPY.gemini.hint }
        ]}
      />

      <div>
        {/* The link first: people need a key before they can paste one */}
        <a
          href={copy.keyPage}
          target="_blank"
          rel="noreferrer"
          className="mb-sm inline-block text-[0.9375rem] font-semibold text-navy underline"
        >
          {copy.keyLink}
        </a>
        <TextField
          ref={keyBox}
          label={`Your ${copy.name} key`}
          hint="It stays on this computer and only goes to this service."
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste your key here"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            if (state !== 'checking') setState('idle')
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-md">
        {/* aria-disabled while checking (extra clicks do nothing), so the button keeps focus */}
        <Button onClick={checkKey} aria-disabled={state === 'checking' || undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-40">
          Check key
        </Button>
        {savedKey && (
          <Button
            variant="ghost"
            onClick={removeKey}
            aria-disabled={state === 'checking' || undefined}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
          >
            Remove key
          </Button>
        )}
      </div>

      <div className="flex min-h-[1.5rem] items-center gap-sm" aria-live="polite">
        {state === 'checking' && <Spinner className="size-5" />}
        {(state === 'works' || (state === 'idle' && savedKey)) && (
          <span className="flex size-6 items-center justify-center rounded-full bg-lime text-ink" aria-hidden>
            <CheckIcon className="size-4" />
          </span>
        )}
        <p
          className={`text-[0.9375rem] font-semibold ${state === 'error' ? 'text-error' : 'text-navy'}`}
          role={state === 'error' ? 'alert' : undefined}
        >
          {status}
        </p>
      </div>

      {openrouterKey && geminiKey && (
        <p className="text-[0.9375rem] text-navy-body">
          Both keys are saved. When {copy.name} is full, Wrenn uses {FREE_PROVIDER_COPY[provider === 'gemini' ? 'openrouter' : 'gemini'].name}.
        </p>
      )}

      {savedKey && requests && (
        <p className="text-[0.9375rem] text-navy-body">
          {requests.left} of {requests.limit} free requests left today. One video uses up to 18.
        </p>
      )}
    </div>
  )
}
