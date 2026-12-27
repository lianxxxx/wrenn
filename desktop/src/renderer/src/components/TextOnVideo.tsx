import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { SUBTITLE_COLORS } from '../../../shared/subtitles'
import { useKeepFocus } from '../editor/useKeepFocus'
import { textShows } from '../editorMedia'
import { MAX_TEXT_CHARS, placeText, TEXT_SCALE, type TextClip, type TextSize } from '../../../shared/timeline'

type Props = {
  // Every text, and the playhead: only the ones on at this time show
  clips: TextClip[]
  time: number
  // How long the video is
  total: number
  // The video's own size, so the text sits on the picture even when it's letterboxed
  width: number
  height: number
  selectedId: string | null
  editingId: string | null
  onSelect: (id: string | null) => void
  onEdit: (id: string | null) => void
  onChange: (clip: TextClip) => void
  onDelete: (id: string) => void
  // Gets the keyboard focus when the focused text is deleted or let go of
  focusHome: RefObject<HTMLElement | null>
}

// The saved video's text size (textAss.ts) is a full line height: letters this size match it
const FONT = 4.7
// Arrow keys move a picked text by this much of the frame (more with Shift)
const NUDGE = 0.01
const BIG_NUDGE = 0.05

const SIZES: { id: TextSize; name: string; short: string }[] = [
  { id: 'small', name: 'Small', short: 'S' },
  { id: 'medium', name: 'Medium', short: 'M' },
  { id: 'large', name: 'Large', short: 'L' }
]

// One button in the floating bar
const BAR_BUTTON =
  'press flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-pill px-sm text-[0.8125rem] font-semibold text-white hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-ink'

// The words, looking like they will in the saved video
function Words({ clip }: { clip: TextClip }) {
  const dark = clip.color === '#111111'
  return (
    <span
      className="rounded-sm px-[0.3em] [box-decoration-break:clone]"
      style={
        clip.style === 'box'
          ? { background: dark ? 'rgba(255,255,255,0.82)' : 'rgba(17,17,17,0.82)' }
          : { textShadow: dark ? '0 0 2px #fff, 0 0 2px #fff' : '0 0 2px #000, 0 0 2px #000' }
      }
    >
      {clip.text}
    </span>
  )
}

// Text right on the preview: click to pick, click again to type, drag to move.
// It fills the preview, finds the video's box in it (like object-contain), and places each text
// at its x and y in that box, the same spot the saved video uses.
export function TextOnVideo({ clips, time, total, width, height, selectedId, editingId, onSelect, onEdit, onChange, onDelete, focusHome }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const keepFocus = useKeepFocus(focusHome)
  const shown = clips.filter((c) => textShows(c, time, total) || c.id === editingId)

  // A text that starts being typed in gets the focus, with its words picked so typing replaces them
  useEffect(() => {
    if (!editingId) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editingId])

  function down(e: PointerEvent<HTMLDivElement>, clip: TextClip): void {
    if (clip.id === editingId) return
    e.stopPropagation()
    e.preventDefault()
    const el = e.currentTarget
    el.focus()
    const rect = frameRef.current?.getBoundingClientRect()
    if (!rect) return
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    el.setPointerCapture(e.pointerId)
    const move = (ev: globalThis.PointerEvent): void => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      if (!moved && Math.hypot(dx, dy) < 3) return
      if (!moved) onSelect(clip.id)
      moved = true
      onChange({ ...clip, ...placeText(clip.x + dx / rect.width, clip.y + dy / rect.height) })
    }
    const up = (): void => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      // A plain click picks it, and a click on the picked one starts typing
      if (!moved) {
        if (selectedId === clip.id) onEdit(clip.id)
        else onSelect(clip.id)
      }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  // Typing is done. Empty text can't be saved, so it gets some words back.
  function finish(clip: TextClip): void {
    if (!clip.text.trim()) onChange({ ...clip, text: 'Your text' })
    onEdit(null)
  }

  function nudge(e: KeyboardEvent<HTMLDivElement>, clip: TextClip): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      onEdit(clip.id)
      return
    }
    const step = e.shiftKey ? BIG_NUDGE : NUDGE
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    onChange({ ...clip, ...placeText(clip.x + d[0], clip.y + d[1]) })
  }

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center [container-type:size]">
      <div
        ref={frameRef}
        {...keepFocus}
        data-testid="video-frame"
        className="relative [container-type:size]"
        style={{ width: `min(100cqw, calc(100cqh * ${width / height}))`, aspectRatio: `${width} / ${height}` }}
      >
        {shown.map((c) => {
          const picked = c.id === selectedId
          const editing = c.id === editingId
          const fontSize = `calc(${FONT}cqmin * ${TEXT_SCALE[c.size]})`
          return (
            <div key={c.id}>
              <div
                data-testid="text-on-video"
                data-editor-keys
                // While typing only the text box inside is a control: a button around it would be a second,
                // nameless stop
                role={editing ? undefined : 'button'}
                tabIndex={editing ? -1 : 0}
                aria-pressed={editing ? undefined : picked}
                aria-label={editing ? undefined : `Text: ${c.text}. Drag to move it, click again to type.`}
                onPointerDown={(e) => down(e, c)}
                onKeyDown={(e) => !editing && nudge(e, c)}
                // A square border, no fill, so you can see each text's box (preview only, never in the video).
                // The picked one gets a thick teal border.
                className={`pointer-events-auto absolute max-w-[80%] touch-none text-center leading-tight font-bold outline-offset-4 outline-solid ${editing ? 'cursor-text' : 'cursor-move'} ${picked ? 'outline-3 outline-teal' : 'outline-1 outline-white/70 focus-visible:outline-3 focus-visible:outline-teal'}`}
                style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, transform: 'translate(-50%, -50%)', fontSize, color: c.color }}
              >
                {editing ? (
                  <input
                    ref={inputRef}
                    aria-label="Text on the video"
                    value={c.text}
                    maxLength={MAX_TEXT_CHARS}
                    onChange={(e) => onChange({ ...c, text: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key !== 'Escape' && e.key !== 'Enter') return
                      // Enter: back to the text itself, so the arrow keys move it. Escape: let go of it.
                      // Leaving the box ends the typing (onBlur).
                      if (e.key === 'Enter') e.currentTarget.parentElement?.focus()
                      else {
                        focusHome.current?.focus()
                        onSelect(null)
                      }
                    }}
                    onBlur={() => finish(c)}
                    className="rounded-sm bg-[rgba(17,17,17,0.82)] px-[0.3em] text-center font-bold min-w-[2ch] outline-none [field-sizing:content]"
                    style={{ color: c.color, fontSize: 'inherit' }}
                  />
                ) : (
                  <Words clip={c} />
                )}
              </div>

              {/* The picked text's look and Delete, just above it (or below, near the top) */}
              {picked && (
                <div
                  className="pointer-events-auto absolute z-10"
                  style={{
                    // Centered on the frame, so it never runs off the side when the text is near an edge
                    left: '50%',
                    top: `${c.y * 100}%`,
                    fontSize,
                    transform: c.y < 0.3 ? 'translate(-50%, 1em)' : 'translate(-50%, calc(-100% - 1em))'
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div role="toolbar" aria-label="Text look" className="flex items-center gap-[2px] rounded-pill bg-ink/90 p-1 text-[0.8125rem] whitespace-nowrap shadow-lg">
                    {(['box', 'plain'] as const).map((style) => (
                      <button key={style} type="button" aria-pressed={c.style === style} onClick={() => onChange({ ...c, style })} className={BAR_BUTTON}>
                        {style === 'box' ? 'Box' : 'Plain'}
                      </button>
                    ))}
                    <span aria-hidden className="mx-1 h-5 w-px bg-white/30" />
                    {SUBTITLE_COLORS.map((o) => (
                      <button
                        key={o.color}
                        type="button"
                        aria-label={o.name}
                        aria-pressed={c.color === o.color}
                        onClick={() => onChange({ ...c, color: o.color })}
                        className="press flex size-8 cursor-pointer items-center justify-center rounded-full hover:bg-white/15"
                      >
                        <span
                          className={`size-5 rounded-full border-2 ${c.color === o.color ? 'border-white' : 'border-white/40'}`}
                          style={{ backgroundColor: o.color }}
                        />
                      </button>
                    ))}
                    <span aria-hidden className="mx-1 h-5 w-px bg-white/30" />
                    {SIZES.map((s) => (
                      <button key={s.id} type="button" aria-label={s.name} title={s.name} aria-pressed={c.size === s.id} onClick={() => onChange({ ...c, size: s.id })} className={BAR_BUTTON}>
                        {s.short}
                      </button>
                    ))}
                    <span aria-hidden className="mx-1 h-5 w-px bg-white/30" />
                    <button type="button" onClick={() => onDelete(c.id)} aria-keyshortcuts="Delete" className={`${BAR_BUTTON} hover:bg-red`}>
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
