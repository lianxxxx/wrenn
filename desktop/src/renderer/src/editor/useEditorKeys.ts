import { useEffect, useRef, type RefObject } from 'react'

// Where typing happens (the editor's keys stay out of it)
const TEXT_BOX =
  'textarea, select, [contenteditable="true"], input:not([type="radio"], [type="checkbox"], [type="range"], [type="color"], [type="file"])'

type Keys = {
  togglePlay: () => void
  split: () => void
  removeSelected: () => void
  deselect: () => void
  undo: () => void
  redo: () => void
  // Saving is starting, or a sound is being recorded or made: the keys wait
  busy: boolean
}

// Keyboard: Space plays and pauses, S splits, Delete removes the picked piece, Ctrl+Z undoes.
// S and Delete only work from the timeline, the tools bar or the page itself, never while
// you're in the side panel (a Delete there must not take out a piece of your video).
export function useEditorKeys(actions: Keys, rootRef: RefObject<HTMLElement | null>, videoRef: RefObject<HTMLElement | null>): void {
  // The newest actions, so the listener is added once
  const keys = useRef(actions)
  keys.current = actions
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      // Text boxes have their own undo. Radio buttons, sliders and the like don't.
      if (el.closest(TEXT_BOX)) return
      // Not while saving starts or while recording
      if (keys.current.busy) return
      // Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes (Cmd on a Mac). Anywhere but a text box.
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault()
          keys.current.undo()
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault()
          keys.current.redo()
        }
        return
      }
      // Every other control keeps its own keys (arrows and Space on a radio button or slider)
      if (e.altKey || el.closest('input')) return
      const onPage = el === document.body || el.tagName === 'MAIN' || el === rootRef.current || el === videoRef.current
      const inTools = !!el.closest('[data-editor-keys]')
      if (e.key === ' ') {
        // A focused button keeps its own Space, unless it's part of the timeline
        if (el.closest('button, a, summary, [role="switch"]') && !el.closest('[data-timeline-key]')) return
        e.preventDefault()
        keys.current.togglePlay()
      } else if (!onPage && !inTools) {
        return
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        keys.current.split()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        keys.current.removeSelected()
      } else if (e.key === 'Escape') {
        // Let go of the picked piece or text
        keys.current.deselect()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rootRef, videoRef])
}
