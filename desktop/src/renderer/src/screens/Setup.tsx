import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AiId, FreeProvider, Settings } from '../../../preload'
import { AI_COPY, API_KEY_NOTE, NO_SANDBOX_NOTE } from '../aiCopy'
import { AiPicker } from '../components/AiPicker'
import { Button } from '../components/Button'
import { ScreenTitle } from '../components/ScreenTitle'
import { FreeAiSetup } from '../components/FreeAiSetup'
import { CheckIcon, Spinner } from '../components/Spinner'
import { TextField } from '../components/TextField'
import { keyWarning } from '../elevenlabsKey'

type Props = {
  // The AI saved in settings (Claude until the user picks)
  ai: AiId
  // Saves the picked AI right away
  onPickAi: (ai: AiId) => Promise<void>
  voiceoverKey: string
  onKeyChange: (key: string) => void
  // The free AI's service and saved keys, and a save for them (right away)
  freeProvider: FreeProvider
  openrouterKey: string
  geminiKey: string
  onSaveFree: (changes: Partial<Settings>) => Promise<void>
  // Saves "setup done" and the key, then goes to Home
  onContinue: () => Promise<void>
}

// Where setup is. People only click buttons here, and Wrenn checks again on its own.
// First they pick Claude, ChatGPT or Free. For Free they pick a service and paste a free key
// (FreeAiSetup). For Claude or ChatGPT these steps run:
//   checking    -> asking the computer for the AI's tool (Claude Code or Codex)
//   missing     -> not installed: "Install ..." installs it for them
//   installing  -> the maker's installer runs hidden in the background
//   signed-out  -> installed, not signed in: "Sign in" opens the tool's own sign-in
//   waiting     -> the sign-in window is open, Wrenn checks until it's done
//   no-sandbox  -> ChatGPT only: its safety sandbox doesn't work here, so Wrenn won't use it
//   found       -> all set
type Status = 'checking' | 'missing' | 'installing' | 'signed-out' | 'waiting' | 'no-sandbox' | 'found'

// Claude's words, kept as names other screens already use
export const INSTALL_URL = AI_COPY.claude.guideUrl
export const INSTALLING_NOTE = AI_COPY.claude.installing
export const INSTALL_ERROR = AI_COPY.claude.installError

// How often to check again while waiting for the user to install or sign in
export const RECHECK_MS = 4000

// Sign-in opens Claude Code in a black command window (it needs one to run), then the browser.
// We say so up front, so the black window doesn't look like something broke.
// On a Mac it's a Terminal window instead (main/ai/shell.ts openInMacTerminal).
const onMac = navigator.userAgent.includes('Mac')
export const SIGN_IN_NOTE = onMac
  ? "A Terminal window opens, then your browser. That's normal. Sign in on the browser page, then close Terminal."
  : "A black window opens, then your browser. That's normal. Sign in on the browser page, then close the black window."
export const SIGN_IN_ERROR = "Wrenn couldn't open the sign-in window. Try again."
export const WAITING_NOTE = onMac
  ? 'Finish signing in on the page that opened in your browser, then close Terminal. Wrenn will notice on its own.'
  : "Finish signing in on the page that opened in your browser, then close the black window. Wrenn will notice on its own."

export function Setup({
  ai,
  onPickAi,
  voiceoverKey,
  onKeyChange,
  freeProvider,
  openrouterKey,
  geminiKey,
  onSaveFree,
  onContinue
}: Props) {
  // Setup starts with "Claude, ChatGPT or Free?". The steps below only run once one is picked.
  const [picked, setPicked] = useState(false)
  const copy = AI_COPY[ai]
  const isFree = ai === 'free'
  // The free AI is ready once a key for the picked service is saved (only after Check key passed)
  const freeReady = Boolean(freeProvider === 'gemini' ? geminiKey : openrouterKey)
  const [status, setStatus] = useState<Status>('checking')
  const [version, setVersion] = useState<string>()
  const [apiKey, setApiKey] = useState(false)
  // Plain words for why the last install didn't work, or ''
  const [installError, setInstallError] = useState('')
  const [signInError, setSignInError] = useState(false)
  // Each check gets a number, so an old, slow answer can't overwrite a newer one
  const latestCheck = useRef(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)

  // Continue saves "setup done", so setup doesn't show again next launch
  async function finish() {
    setSaving(true)
    setSaveError(false)
    try {
      await onContinue()
    } catch {
      setSaveError(true)
      setSaving(false)
    }
  }

  const check = useCallback(
    async (waitingForSignIn = false) => {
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
      if (!result.installed) setStatus('missing')
      else if (!result.signedIn) setStatus(waitingForSignIn ? 'waiting' : 'signed-out')
      else if (result.sandboxMissing) setStatus('no-sandbox')
      else setStatus('found')
    },
    [ai]
  )

  // Pick an AI: save it right away, then look for it
  async function pick(next: AiId) {
    latestCheck.current++
    setStatus('checking')
    setInstallError('')
    setSaveError(false)
    try {
      // Saved first, so the steps below look for the AI that was just picked
      await onPickAi(next)
      moveFocus.current = true
      setPicked(true)
    } catch {
      setSaveError(true)
    }
  }

  // "Change" goes back to the pick step. Any check still on its way is thrown away.
  function change() {
    latestCheck.current++
    moveFocus.current = true
    setPicked(false)
  }

  // The card's content swaps after a pick or a Change, and the clicked button disappears.
  // Move keyboard focus into the new content, so keyboard users don't land back at the top.
  const box = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const target = picked ? box.current : document.getElementById('ai-picker-title')
    target?.focus()
  }, [picked])

  // First check once an AI is picked (and again if the saved AI changes).
  // The free AI has nothing to look for: FreeAiSetup checks the key instead.
  useEffect(() => {
    if (picked && !isFree) check()
  }, [picked, isFree, check])

  // While someone is installing or signing in, check again every few seconds.
  // Not during Wrenn's own install: that one tells us when it's done.
  useEffect(() => {
    if (!picked || isFree || status === 'checking' || status === 'installing' || status === 'found' || status === 'no-sandbox')
      return
    const timer = window.setInterval(() => check(status === 'waiting'), RECHECK_MS)
    return () => window.clearInterval(timer)
  }, [picked, isFree, status, check])

  async function signIn() {
    setStatus('waiting')
    setSignInError(false)
    try {
      await window.api.openAiSignIn(ai)
    } catch {
      setSignInError(true)
      setStatus('signed-out')
    }
  }

  async function install() {
    // Throw away any check still on its way, so it can't flip the screen back to "missing"
    latestCheck.current++
    setInstallError('')
    setStatus('installing')
    let result
    try {
      result = await window.api.installAi(ai)
    } catch {
      result = { ok: false as const, message: copy.installError }
    }
    if (!result.ok) {
      setInstallError(result.message)
      setStatus('missing')
      return
    }
    // Installed: check again, which moves on to signing in
    check()
  }

  // Says why Continue is greyed out
  const blocked = !picked
    ? 'Pick Claude, ChatGPT or Free first.'
    : isFree
      ? freeReady
        ? ''
        : 'Check your free key first.'
      : status === 'missing' || status === 'installing'
      ? `Install ${copy.tool} first.`
      : status === 'no-sandbox'
        ? 'Pick Claude first.'
        : status === 'checking'
          ? ''
          : `Sign in to ${copy.name} first.`

  return (
    <div className="mx-auto w-full max-w-[672px]">
      <ScreenTitle
        title="Let's get you set up"
        sub={
          picked
            ? copy.intro
            : "Wrenn uses an AI to build your videos: one you already pay for, or a free one. We'll get it ready in a couple of clicks."
        }
      />

      <div ref={box} tabIndex={-1} className="rounded-lg border-2 border-line bg-card p-lg outline-none">
        {!picked ? (
          <AiPicker onPick={pick} />
        ) : isFree ? (
          <>
            <div className="mb-lg flex flex-wrap items-center justify-between gap-md">
              <h2 className="font-display text-2xl leading-tight text-navy">Use a free AI</h2>
              <ChangeButton onClick={change} />
            </div>
            <FreeAiSetup
              provider={freeProvider}
              openrouterKey={openrouterKey}
              geminiKey={geminiKey}
              onSave={onSaveFree}
            />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-md">
              <Steps status={status} tool={copy.tool} name={copy.name} />
              {/* Hidden while installing, so a finished install can't land on the other AI's screen */}
              {status !== 'installing' && <ChangeButton onClick={change} />}
            </div>

            <div className="mt-lg border-t-2 border-line pt-lg" aria-live="polite">
              {status === 'checking' && (
                <Row
                  icon={<Spinner className="size-8" />}
                  title={`Looking for ${copy.tool}...`}
                  text="Checking your computer."
                />
              )}

              {status === 'missing' && (
                <>
                  <Row
                    icon={<Badge>1</Badge>}
                    title={`Install ${copy.tool}`}
                    text="Wrenn installs it for you in the background. No terminal needed."
                  />
                  <Actions>
                    <Button onClick={install}>Install {copy.tool}</Button>
                    <a
                      href={copy.planUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[0.9375rem] font-semibold text-navy underline"
                    >
                      {copy.planText}
                    </a>
                  </Actions>
                  {installError && (
                    <div className="mt-md ml-[56px] rounded-sm border-2 border-red bg-card px-md py-sm">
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

              {status === 'installing' && (
                <Row
                  icon={<Spinner className="size-8" />}
                  title={`Installing ${copy.tool}...`}
                  text={copy.installing}
                />
              )}

              {status === 'signed-out' && (
                <>
                  <Row icon={<Badge>2</Badge>} title={`Sign in to ${copy.name}`} text={SIGN_IN_NOTE} />
                  <Actions>
                    <Button onClick={signIn}>Sign in</Button>
                  </Actions>
                  {signInError && (
                    <p role="alert" className="mt-md ml-[56px] text-[0.9375rem] font-semibold text-error">
                      {SIGN_IN_ERROR}
                    </p>
                  )}
                </>
              )}

              {status === 'waiting' && (
                <>
                  <Row
                    icon={<Spinner className="size-8" />}
                    title="Waiting for you to sign in..."
                    text={WAITING_NOTE}
                  />
                  <Actions>
                    <Button variant="ghost" onClick={signIn}>
                      Open sign-in again
                    </Button>
                  </Actions>
                </>
              )}

              {status === 'no-sandbox' && (
                <>
                  <Row
                    icon={
                      // The "!" means it's not just the color that says something is wrong
                      <span
                        className="flex size-10 items-center justify-center rounded-full bg-orange font-bold text-ink"
                        aria-hidden
                      >
                        !
                      </span>
                    }
                    title={`${copy.name} can't be used here`}
                    text={NO_SANDBOX_NOTE}
                  />
                  <Actions>
                    <Button onClick={change}>Pick a different AI</Button>
                  </Actions>
                </>
              )}

              {status === 'found' && (
                <Row
                  icon={
                    <span className="flex size-10 items-center justify-center rounded-full bg-lime text-ink">
                      <CheckIcon />
                    </span>
                  }
                  title="You're all set"
                  text={`${copy.tool}${version ? ` ${version}` : ''} is ready. Wrenn will use it to build your videos.${apiKey ? ` ${API_KEY_NOTE}` : ''}`}
                />
              )}
            </div>
          </>
        )}
      </div>

      <TextField
        className="mt-xl"
        label="ElevenLabs key (optional)"
        hint="Lets ElevenLabs make a new song for your videos. You can skip this and add it later in Settings."
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste your key here"
        warning={keyWarning(voiceoverKey)}
        value={voiceoverKey}
        onChange={(e) => onKeyChange(e.target.value)}
      />

      <div className="mt-xl flex items-center justify-end gap-md">
        {!saveError && (isFree || status !== 'found') && blocked && <p className="text-[0.9375rem] text-navy-body">{blocked}</p>}
        {saveError && (
          <p className="text-[0.9375rem] font-semibold text-navy" role="alert">
            Couldn't save your settings. Try again.
          </p>
        )}
        <Button onClick={finish} disabled={!picked || (isFree ? !freeReady : status !== 'found') || saving}>
          {saving ? 'Saving...' : 'Continue'}
        </Button>
      </div>
    </div>
  )
}

// The two steps at the top, so people see how far along they are
function Steps({ status, tool, name }: { status: Status; tool: string; name: string }) {
  const installed = status === 'signed-out' || status === 'waiting' || status === 'found' || status === 'no-sandbox'
  const signedIn = status === 'found' || status === 'no-sandbox'
  const items = [
    { label: `Install ${tool}`, done: installed },
    { label: `Sign in to ${name}`, done: signedIn }
  ]
  return (
    <ol className="flex gap-lg">
      {items.map((item, i) => (
        <li key={item.label} className="flex items-center gap-sm text-[0.9375rem] font-semibold text-navy">
          <span
            className={`flex size-6 items-center justify-center rounded-full text-[0.8125rem] ${item.done ? 'bg-lime text-ink' : 'border-2 border-line text-navy-body'}`}
          >
            {item.done ? <CheckIcon className="size-4" /> : i + 1}
          </span>
          <span className={item.done ? '' : 'text-navy-body'}>
            {item.label}
            <span className="sr-only">{item.done ? ' (done)' : ' (not done yet)'}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

// Back to "Claude, ChatGPT or Free?"
function ChangeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer text-[0.9375rem] font-semibold text-navy underline"
      aria-label="Change AI"
    >
      Change
    </button>
  )
}

function Row({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-center gap-md">
      <span className="flex size-10 shrink-0 items-center justify-center">{icon}</span>
      <div>
        <p className="font-display text-2xl leading-tight text-navy">{title}</p>
        <p className="text-base text-navy-body">{text}</p>
      </div>
    </div>
  )
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span
      className="flex size-10 items-center justify-center rounded-full bg-sky font-display text-xl text-ink"
      aria-hidden
    >
      {children}
    </span>
  )
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-lg ml-[56px] flex flex-wrap items-center gap-md">{children}</div>
}
