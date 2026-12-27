import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { AiId } from '../../../preload'
import { AI_COPY, API_KEY_NOTE, NO_SANDBOX_NOTE } from '../aiCopy'
import { Button } from '../components/Button'
import { CheckIcon, Spinner } from '../components/Spinner'
import { RECHECK_MS, SIGN_IN_ERROR, SIGN_IN_NOTE, WAITING_NOTE } from '../screens/Setup'

// The picked AI's status, the same check the setup screen uses (main/ai/).
//   checking   -> asking the computer
//   ready      -> installed and signed in
//   missing    -> not installed (or it stopped working)
//   installing -> the maker's installer runs hidden in the background
//   signed-out -> installed, but needs a new sign-in
//   waiting    -> the sign-in window is open, Wrenn checks until it's done
//   no-sandbox -> ChatGPT only: its safety sandbox doesn't work here, so Wrenn won't use it
type AiState = 'checking' | 'ready' | 'missing' | 'installing' | 'signed-out' | 'waiting' | 'no-sandbox'

export function AiCheck({ ai }: { ai: AiId }) {
  const copy = AI_COPY[ai]
  const [state, setStateOnly] = useState<AiState>('checking')
  const stateRef = useRef(state)
  stateRef.current = state
  const boxRef = useRef<HTMLDivElement>(null)
  const nameId = useId()

  // The buttons change with the status. If the one in use goes away, keyboard focus moves to this
  // whole part instead of getting lost, so the next Tab is the next button here.
  const setState = useCallback((next: AiState) => {
    if (next !== stateRef.current && boxRef.current?.contains(document.activeElement)) boxRef.current.focus()
    setStateOnly(next)
  }, [])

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
  }, [ai, setState])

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
    <div ref={boxRef} role="group" aria-labelledby={nameId} tabIndex={-1} className="rounded-sm">
      <div id={nameId} className="text-[0.9375rem] font-semibold text-navy">{copy.tool}</div>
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
