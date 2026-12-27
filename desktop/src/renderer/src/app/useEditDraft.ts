import { useCallback, useEffect, useState } from 'react'
import { emptyEditDraft, restoreEditDraft, savedEditDraft, type EditDraft } from '../data'
import { changesEdit, useEditHistory } from '../editHistory'

// The edit on "Edit my video": the draft itself, its undo steps, and saving it to disk as it changes.
export function useEditDraft() {
  const [editDraft, setEditDraft] = useState<EditDraft>(emptyEditDraft)

  // Undo and redo in the editor (editHistory.ts). A new video starts with no steps.
  const editHistory = useEditHistory(editDraft, setEditDraft)
  const { record: recordEdit, reset: resetEditHistory } = editHistory
  // Stays the same function between renders, so the editor's effects don't run again for nothing
  const updateEdit = useCallback(
    (changes: Partial<EditDraft>) => {
      if ('videoPath' in changes) resetEditHistory()
      else if (changesEdit(changes)) recordEdit()
      setEditDraft((d) => ({ ...d, ...changes }))
    },
    [recordEdit, resetEditHistory]
  )

  // The edit is saved to edit-draft.json, so closing the app doesn't lose it (see main/editDraft.ts).
  // Read once when the app opens. Until then nothing is saved, so the empty start can't wipe it.
  const [editLoaded, setEditLoaded] = useState(false)
  useEffect(() => {
    let alive = true
    window.api
      .loadEditDraft()
      .then((saved) => {
        const draft = restoreEditDraft(saved)
        if (alive && draft) setEditDraft(draft)
      })
      .catch(() => {
        // Can't read it: start empty
      })
      .finally(() => {
        if (alive) setEditLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [])
  // Saved a short moment after the last change. No video: nothing to keep. A video that is
  // still being read (no timeline yet) leaves the saved edit alone until it's ready.
  const [editSaveFailed, setEditSaveFailed] = useState(false)
  useEffect(() => {
    if (!editLoaded) return
    let waiting = true
    const save = (): void => {
      if (!waiting) return
      waiting = false
      if (!editDraft.videoPath) window.api.clearEditDraft().catch(() => {})
      else if (editDraft.timeline) {
        window.api.saveEditDraft(savedEditDraft(editDraft)).then(
          (saved) => setEditSaveFailed(!saved),
          () => setEditSaveFailed(true)
        )
      }
    }
    const timer = setTimeout(save, 300)
    // Closing the app inside that short moment: save right away (main/index.ts sends this and waits)
    window.addEventListener('wrenn-closing', save)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('wrenn-closing', save)
    }
  }, [editDraft, editLoaded])

  return { editDraft, setEditDraft, updateEdit, editHistory, resetEditHistory, editSaveFailed }
}
