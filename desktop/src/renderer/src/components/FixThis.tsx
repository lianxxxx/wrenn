import { useEffect, useRef, useState } from 'react'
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
  url: string
  // Like "1080 / 1920"
  shape: string
  // Moves the preview, when a scene's picture is clicked
  onGoTo: (seconds: number) => void
  onFix: (fix: FixRequest) => Promise<void>
}

// "Fix this" on a finished video: pick one change, maybe add one line, done.
export function FixThis({ video, url, shape, at, duration, onGoTo, onFix }: Props) {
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
      {kind === 'scene' && info.scenes.length > 1 && duration > 0 && (
        <Scenes starts={info.scenes} duration={duration} url={url} shape={shape} picked={scene - 1} onPick={onGoTo} />
      )}
      {kind === 'scene' && (
        <p className="mt-md text-[0.9375rem] text-navy" role="status">
          {info.scenes.length > 1 ? `Scene ${scene}, from ${clock(info.scenes[scene - 1])} to ${clock(end)}.` : `The part around ${clock(at)}. Move the video to pick another one.`}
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

// A picture of each scene. Clicking one moves the video there, and moving the video picks its scene.
function Scenes({ starts, duration, url, shape, picked, onPick }: { starts: number[]; duration: number; url: string; shape: string; picked: number; onPick: (seconds: number) => void }) {
  const grid = useRef<HTMLDivElement>(null)
  // The middle of a scene: by then everything has come in
  const middles = starts.map((start, i) => (start + (starts[i + 1] ?? duration)) / 2)
  const times = middles.join()

  // One hidden video goes past every scene and draws it. A video per picture loads too slowly, and some stay empty.
  useEffect(() => {
    const source = document.createElement('video')
    source.muted = true
    source.preload = 'auto'
    const canvases = grid.current?.querySelectorAll('canvas') ?? []
    const list = times.split(',').map(Number)
    let i = 0
    source.onloadeddata = () => (source.currentTime = list[0])
    source.onseeked = () => {
      const canvas = canvases[i]
      if (!canvas) return
      canvas.width = 200
      canvas.height = Math.round((200 * source.videoHeight) / source.videoWidth)
      canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height)
      i++
      if (i < list.length) source.currentTime = list[i]
    }
    source.src = url
    return () => {
      source.onseeked = null
      source.removeAttribute('src')
      source.load()
    }
  }, [url, times])

  return (
    <fieldset className="mt-md">
      <legend className="mb-sm text-[0.9375rem] font-semibold text-navy">Which scene?</legend>
      <div ref={grid} className="grid grid-cols-5 gap-sm">
        {starts.map((start, i) => (
            <label key={start} className="relative cursor-pointer">
              <input type="radio" name="fix-scene" aria-label={`Scene ${i + 1}, at ${clock(start)}`} checked={picked === i} onChange={() => onPick(middles[i])} className="peer sr-only" />
              <canvas
                aria-hidden
                style={{ aspectRatio: shape }}
                className="w-full rounded-sm border-2 border-line object-cover transition-colors duration-150 peer-checked:border-teal peer-checked:outline-2 peer-checked:outline-teal peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal"
              />
              <span className={`mt-xs block text-center text-[0.8125rem] ${picked === i ? 'font-semibold text-navy' : 'text-navy-body'}`}>{i + 1}</span>
            </label>
        ))}
      </div>
    </fieldset>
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
