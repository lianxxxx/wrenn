import { useId, type ReactNode } from 'react'
import { clock } from '../editorMedia'

// The player bar's tools: a round icon button, quiet until hovered. Its name and key show as a
// small tip above it on hover and on keyboard focus (the icon alone says less than words).
// Switched off with aria-disabled (clicks do nothing): really disabling it would throw keyboard
// focus off the button right after using it, like after the last Undo. Tab still skips it.
function IconTool({ name, tip, keys, onClick, disabled, children }: { name: string; tip: string; keys?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  const tipId = useId()
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        onClick={() => !disabled && onClick()}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        aria-label={name}
        aria-describedby={tipId}
        aria-keyshortcuts={keys}
        className="press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-line text-navy transition-colors duration-150 hover:bg-sky-soft aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent dark:hover:bg-teal/25"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {children}
        </svg>
      </button>
      <span
        id={tipId}
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-xs -translate-x-1/2 rounded-sm bg-ink px-sm py-1 text-[0.8125rem] font-semibold whitespace-nowrap text-white opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100"
      >
        {tip}
      </span>
    </span>
  )
}

type Props = {
  playing: boolean
  time: number
  total: number
  togglePlay: () => void
  undo: () => void
  redo: () => void
  split: () => void
  removeSelected: () => void
  cutPauses: () => void
  canUndo: boolean
  canRedo: boolean
  canDelete: boolean
  canCutPauses: boolean
  findingPauses: boolean
  busy: boolean
}

// The player bar, one row: play and time on the left, the cutting tools on the right as icons.
// Each tool shows its name and key on hover and on keyboard focus.
export function EditorToolbar({ playing, time, total, togglePlay, undo, redo, split, removeSelected, cutPauses, canUndo, canRedo, canDelete, canCutPauses, findingPauses, busy }: Props) {
  return (
    <div className="flex items-center gap-sm" role="toolbar" aria-label="Editing tools" data-editor-keys>
      <button
        type="button"
        className="press inline-flex shrink-0 cursor-pointer items-center gap-xs rounded-pill border-2 border-navy bg-navy px-md py-xs text-[0.9375rem] font-semibold text-cream"
        onClick={togglePlay}
        aria-keyshortcuts="Space"
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
          </svg>
        )}
        {playing ? 'Pause' : 'Play'}
      </button>
      <span className="shrink-0 px-xs text-[0.9375rem] font-semibold whitespace-nowrap text-navy tabular-nums">
        <span aria-hidden>
          {clock(time)} / {clock(total)}
        </span>
        <span className="sr-only">
          At {clock(time)} of {clock(total)}
        </span>
      </span>
      {/* The cutting tools, together on the right */}
      <div className="ml-auto flex items-center gap-xs">
        <IconTool name="Undo" tip="Undo (Ctrl+Z)" keys="Control+Z" onClick={undo} disabled={!canUndo || busy}>
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </IconTool>
        <IconTool name="Redo" tip="Redo (Ctrl+Shift+Z)" keys="Control+Shift+Z Control+Y" onClick={redo} disabled={!canRedo || busy}>
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
        </IconTool>
        <IconTool name="Split" tip="Split (S)" keys="S" onClick={split} disabled={busy}>
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12" />
        </IconTool>
        <IconTool name="Delete" tip="Delete (Del)" keys="Delete" onClick={removeSelected} disabled={!canDelete || busy}>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </IconTool>
        <IconTool
          name={findingPauses ? 'Finding pauses...' : 'Cut pauses'}
          tip={findingPauses ? 'Finding pauses...' : 'Cut pauses'}
          onClick={cutPauses}
          disabled={findingPauses || !canCutPauses || busy}
        >
          <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
        </IconTool>
      </div>
    </div>
  )
}
