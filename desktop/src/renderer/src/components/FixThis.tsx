import { useEffect, useState } from 'react'
import { FIX_NOTE_MAX, KEEP_DAYS, type FixInfo, type FixKind, type FixRequest } from '../../../shared/fixes'
import { cleanError } from '../data'
import { Button } from './Button'
import { TextField } from './TextField'

const CHOICES: { kind: FixKind; name: string }[] = [
  { kind: 'faster', name: 'Faster' },
  { kind: 'bigger-text', name: 'Bigger text' },
  { kind: 'opening', name: 'New opening' },
  { kind: 'scene', name: 'Change this scene' },
  { kind: 'music', name: 'Different music' },
  { kind: 'own', name: 'Something else' }
]
const MUSIC: { vibe: NonNullable<FixRequest['vibe']>; name: string }[] = [
  { vibe: 'playful', name: 'Playful' },
  { vibe: 'clean', name: 'Clean' },
  { vibe: 'bold', name: 'Bold' },
  { vibe: 'calm', name: 'Calm' },
  { vibe: 'none', name: 'No music' }
]

const clock = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

type Props = {
  video: string
  // Where the preview is now, in seconds: "Change this scene" means that scene
  at: number
  duration: number
  onFix: (fix: FixRequest) => Promise<void>
}

// "Fix this" on a finished video: pick one change, maybe add one line, done.
export function FixThis({ video, at, duration, onFix }: Props) {
  const [info, setInfo] = useState<FixInfo | null>(null)
  const [kind, setKind] = useState<FixKind | null>(null)
  const [vibe, setVibe] = useState<FixRequest['vibe']>()
  const [note, setNote] = useState('')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let here = true
    window.api.fixInfo(video).then(
      (i) => here && setInfo(i),
      () => here && setInfo({ can: 'old', scenes: [] })
    )
    return () => {
      here = false
    }
  }, [video])

  if (!info) return null
  if (info.can === 'old') {
    return (
      <section aria-labelledby="fix-this" className="mt-xl border-t-2 border-line pt-lg">
        <Title />
        <p className="mt-xs text-[0.9375rem] text-navy-body">
          This one is too old to change here. Wrenn keeps a video's working files for {KEEP_DAYS} days. "Edit this video" still works.
        </p>
      </section>
    )
  }

  const scene = info.scenes.filter((start) => start <= at).length
  const end = info.scenes[scene] ?? duration
  const ready = kind && (kind !== 'own' || note.trim()) && (kind !== 'music' || vibe)

  async function start(): Promise<void> {
    if (!kind || starting) return
    setError('')
    setStarting(true)
    try {
      await onFix({ video, kind, ...(kind === 'music' ? { vibe } : note.trim() ? { note: note.trim() } : {}), ...(kind === 'scene' ? { at } : {}) })
    } catch (e) {
      setError(cleanError(e))
      setStarting(false)
    }
  }

  return (
    <section aria-labelledby="fix-this" className="mt-xl border-t-2 border-line pt-lg">
      <Title />
      <p className="mt-xs text-[0.9375rem] text-navy-body">
        {info.can === 'all' ? `Pick one change. ${info.aiName} leaves the rest alone, and this version stays.` : 'You can give this video other music. This version stays.'}
      </p>
      <Chips legend="What to change" name="fix-kind" options={CHOICES.filter((c) => info.can === 'all' || c.kind === 'music').map((c) => ({ id: c.kind, name: c.name }))} value={kind} onChange={setKind} />
      {kind === 'scene' && (
        <p className="mt-md text-[0.9375rem] text-navy" role="status">
          {info.scenes.length > 1 ? `Scene ${scene}, from ${clock(info.scenes[scene - 1])} to ${clock(end)}.` : `The part around ${clock(at)}.`} Move the video to pick another one.
        </p>
      )}
      {kind === 'music' && <Chips legend="What kind of music" name="fix-music" options={MUSIC.map((m) => ({ id: m.vibe, name: m.name }))} value={vibe ?? null} onChange={setVibe} />}
      {kind && kind !== 'music' && (
        <TextField
          className="mt-md"
          label={kind === 'own' ? 'What should change?' : 'In your own words (optional)'}
          maxLength={FIX_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && ready) void start()
          }}
        />
      )}
      {kind && (
        <Button className="mt-md" onClick={start} disabled={!ready || starting}>
          {starting ? 'Starting...' : 'Make this change'}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-sm text-[0.9375rem] font-semibold text-error">
          {error}
        </p>
      )}
    </section>
  )
}

function Title() {
  return (
    <h2 id="fix-this" className="font-display text-[1.5rem] leading-[1.1] text-navy">
      Fix this
    </h2>
  )
}

// Pills that wrap to the next line. Real radio buttons underneath, so arrow keys work.
function Chips<T extends string>({ legend, name, options, value, onChange }: { legend: string; name: string; options: { id: T; name: string }[]; value: T | null; onChange: (value: T) => void }) {
  return (
    <fieldset className="mt-md">
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-sm">
        {options.map((o) => (
          <label key={o.id} className="relative cursor-pointer">
            <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="peer sr-only" />
            <span className="flex items-center rounded-pill border-2 border-line px-md py-xs text-[0.9375rem] font-semibold text-navy transition-colors duration-150 hover:border-navy peer-checked:border-navy peer-checked:bg-navy peer-checked:text-cream peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal">
              {o.name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
