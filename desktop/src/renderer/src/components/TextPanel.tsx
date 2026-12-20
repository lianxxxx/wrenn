// The editor's Text tab: words on screen, each shown from one time to another.
// One column. Each text is a short row (its words and when it shows); one is open at a time
// to change it, so the panel stays short. New text starts at the playhead and stays 3 seconds.

import { useState } from 'react'
import { SUBTITLE_COLORS } from '../../../shared/subtitles'
import { MAX_TEXT_CHARS, MAX_TEXT_CLIPS, type TextClip, type TextPosition } from '../../../shared/timeline'
import { newId } from '../data'
import { clock } from '../editorMedia'
import { Segmented } from './SubtitleOptions'

const POSITIONS: { id: TextPosition; name: string }[] = [
  { id: 'top', name: 'Top' },
  { id: 'middle', name: 'Middle' },
  { id: 'bottom', name: 'Bottom' }
]
const LOOKS: { id: TextClip['style']; name: string }[] = [
  { id: 'box', name: 'Box' },
  { id: 'plain', name: 'Plain' }
]
const COLORS = SUBTITLE_COLORS.map((c) => ({ id: c.color, name: c.name }))

// How long new text stays on screen (seconds)
const NEW_LENGTH = 3

const field =
  'w-full rounded-sm border-2 border-line bg-card px-sm py-xs text-base text-navy outline-none focus:border-teal'
const label = 'flex flex-col gap-xs text-[0.9375rem] font-semibold text-navy'
const small =
  'press cursor-pointer rounded-pill border-2 border-line px-md py-xs text-[0.875rem] font-semibold text-navy hover:border-navy'

type Props = {
  clips: TextClip[]
  // The playhead and the video's length, both in seconds on the timeline
  time: number
  total: number
  onChange: (clips: TextClip[]) => void
  disabled?: boolean
}

const round = (n: number): number => Math.round(n * 10) / 10

// A time in seconds, typed freely and used when the box is left (or Enter), so clearing the
// box to type a new number doesn't move the text to 0 on the way
function SecondsField({ name, value, total, onCommit }: { name: string; value: number; total: number; onCommit: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  function commit(): void {
    if (typed === null) return
    const n = Number(typed.replace(',', '.'))
    setTyped(null)
    if (typed.trim() !== '' && Number.isFinite(n)) onCommit(n)
  }
  return (
    <label className={label}>
      {name}
      <input
        type="number"
        className={field}
        min={0}
        max={total}
        step={0.1}
        value={typed ?? String(value)}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
    </label>
  )
}

export function TextPanel({ clips, time, total, onChange, disabled = false }: Props) {
  // The text being changed. A new one opens by itself.
  const [open, setOpen] = useState<string | null>(null)

  function add(): void {
    const at = round(Math.min(time, Math.max(0, total - 0.5)))
    const clip: TextClip = {
      id: newId(),
      text: 'Your text',
      at,
      end: round(Math.min(total, at + NEW_LENGTH)),
      position: 'middle',
      style: 'box',
      color: '#ffffff'
    }
    onChange([...clips, clip])
    setOpen(clip.id)
  }

  function update(id: string, changes: Partial<TextClip>): void {
    onChange(clips.map((c) => (c.id === id ? { ...c, ...changes } : c)))
  }

  // Kept inside the video, and the end always after the start
  function setTimes(c: TextClip, at: number, end: number): void {
    const start = round(Math.min(Math.max(0, at), Math.max(0, total - 0.1)))
    update(c.id, { at: start, end: round(Math.min(total, Math.max(start + 0.1, end))) })
  }

  return (
    <div className="flex flex-col gap-md">
      <p className="text-[0.8125rem] font-medium text-navy-body">Starts at the playhead and shows for 3 seconds.</p>
      <button
        type="button"
        onClick={add}
        disabled={disabled || clips.length >= MAX_TEXT_CLIPS}
        className="press inline-flex cursor-pointer items-center justify-center gap-xs rounded-pill border-2 border-navy px-md py-xs text-[0.9375rem] font-semibold text-navy hover:bg-sky-soft disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-teal/25"
      >
        Add text
      </button>

      {clips.map((c, i) =>
        open !== c.id ? (
          // Closed: the words and when they show, one tap to change
          <button
            key={c.id}
            type="button"
            onClick={() => setOpen(c.id)}
            aria-label={`Change text ${i + 1}: ${c.text}, ${clock(c.at)} to ${clock(c.end)}`}
            className="press flex cursor-pointer items-center justify-between gap-sm rounded-md border-2 border-line px-sm py-xs text-left hover:border-navy"
          >
            <span className="truncate text-[0.9375rem] font-semibold text-navy">{c.text || 'Your text'}</span>
            <span className="shrink-0 text-[0.8125rem] text-navy-body tabular-nums">
              {clock(c.at)} to {clock(c.end)}
            </span>
          </button>
        ) : (
          <section key={c.id} aria-label={`Text ${i + 1}`} className="flex flex-col gap-sm rounded-md border-2 border-navy p-sm">
            <label className={label}>
              Text {i + 1}
              <input
                className={field}
                value={c.text}
                maxLength={MAX_TEXT_CHARS}
                onChange={(e) => update(c.id, { text: e.target.value })}
                // Empty text can't be saved: put something back when they leave the box
                onBlur={(e) => {
                  if (!e.target.value.trim()) update(c.id, { text: 'Your text' })
                }}
              />
            </label>
            <Segmented legend="Where" name={`text-pos-${c.id}`} value={c.position} options={POSITIONS} onChange={(position) => update(c.id, { position })} />
            <Segmented legend="Look" name={`text-look-${c.id}`} value={c.style} options={LOOKS} onChange={(style) => update(c.id, { style })} />
            <Segmented legend="Color" name={`text-color-${c.id}`} value={c.color} options={COLORS} onChange={(color) => update(c.id, { color })} />
            <SecondsField name="From (seconds)" value={c.at} total={total} onCommit={(n) => setTimes(c, n, c.end + (n - c.at))} />
            <SecondsField name="Until (seconds)" value={c.end} total={total} onCommit={(n) => setTimes(c, c.at, n)} />
            <div className="flex flex-wrap gap-sm">
              <button type="button" onClick={() => setTimes(c, time, time + (c.end - c.at))} className={small}>
                Move to playhead
              </button>
              <button
                type="button"
                onClick={() => onChange(clips.filter((x) => x.id !== c.id))}
                aria-label={`Remove text ${i + 1}`}
                className={`${small} hover:border-error hover:text-error`}
              >
                Remove
              </button>
              <button type="button" onClick={() => setOpen(null)} className={small}>
                Done
              </button>
            </div>
          </section>
        )
      )}
    </div>
  )
}
