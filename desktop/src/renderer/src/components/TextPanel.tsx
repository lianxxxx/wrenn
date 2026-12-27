// The editor's Text tab: one button. The text itself is changed right on the video
// (TextOnVideo.tsx) and moved in time on the timeline's Text row.

import { MAX_TEXT_CLIPS, type TextClip } from '../../../shared/timeline'
import { newId } from '../data'

// How long new text stays on screen (seconds)
const NEW_LENGTH = 3

/** New text at the playhead, in the middle of the frame, 3 seconds long (less near the end) */
export function newTextClip(time: number, total: number): TextClip {
  // Down to a tenth of a second, never up: it must be on screen at the playhead
  const at = Math.floor(Math.min(time, Math.max(0, total - 0.5)) * 10) / 10
  return {
    id: newId(),
    text: 'Your text',
    at,
    end: Math.min(total, at + NEW_LENGTH),
    x: 0.5,
    y: 0.5,
    style: 'box',
    color: '#ffffff',
    size: 'medium'
  }
}

type Props = {
  count: number
  onAdd: () => void
  disabled?: boolean
}

export function TextPanel({ count, onAdd, disabled = false }: Props) {
  const full = count >= MAX_TEXT_CLIPS
  return (
    <div className="flex flex-col gap-md">
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled || full}
        className="press inline-flex cursor-pointer items-center justify-center gap-xs rounded-pill border-2 border-navy px-md py-xs text-[0.9375rem] font-semibold text-navy hover:bg-sky-soft disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-teal/25"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add text
      </button>
      <p className="text-[0.8125rem] font-medium text-navy-body">
        {full ? `That's ${MAX_TEXT_CLIPS} texts, the most one video can have.` : 'Type right on the video and drag it where you want it. Drag it on the timeline to change when it shows.'}
      </p>
    </div>
  )
}
