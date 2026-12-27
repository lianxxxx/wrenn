import { useCallback, useEffect, useRef, useState } from 'react'
import { cleanError, draftFileUrl, editRequest, hasEdits, type EditDraft, type EditEvent } from '../data'
import type { OpenVideo, Screen } from './screens'

type Options = {
  editDraft: EditDraft
  setScreen: (screen: Screen) => void
  setOpenVideo: (open: OpenVideo) => void
  setStopped: (stopped: boolean) => void
  // Must stay the same function between renders, or the edit listener starts over each time
  refreshVideos: () => Promise<void>
}

// The edit job: "Save my video" in the editor, its progress, and stopping it.
export function useEditJob({ editDraft, setScreen, setOpenVideo, setStopped, refreshVideos }: Options) {
  // The edit being made right now ("Edit my video", see main/edit/run.ts)
  const [editEvent, setEditEvent] = useState<EditEvent | null>(null)
  const [editSteps, setEditSteps] = useState<NonNullable<EditEvent['step']>[]>([])
  const [editStarting, setEditStarting] = useState(false)
  const [editError, setEditError] = useState('')
  const editIdRef = useRef<string | null>(null)
  // The newest event of an edit that started before startEdit answered with its id
  const earlyEdit = useRef(new Map<string, EditEvent>())

  // The edit's own video, for Before and after on Done. It plays from wrenn-media://file/, which
  // serves the saved edit's files (the preview's blob: address is gone once the editor closes).
  const latestEdit = useRef(editDraft)
  latestEdit.current = editDraft
  // The timeline as it was in the last finished video: that work is done, so it can be replaced
  const [savedTimeline, setSavedTimeline] = useState<EditDraft['timeline']>(null)
  const unfinishedEdit = editDraft.timeline !== savedTimeline && hasEdits(editDraft)
  const applyEditEvent = useCallback(
    (event: EditEvent) => {
      if (event.stage === 'done' && event.video) {
        editIdRef.current = null
        const source = latestEdit.current
        setSavedTimeline(source.timeline)
        const before = source.videoUrl || (source.videoPath ? draftFileUrl(source.videoPath) : undefined)
        setOpenVideo({ video: event.video, isNew: true, note: event.message, before })
        setScreen('done')
        refreshVideos()
      } else if (event.stage === 'cancelled') {
        editIdRef.current = null
      } else {
        setEditEvent(event)
      }
    },
    [refreshVideos, setOpenVideo, setScreen]
  )

  useEffect(() => {
    return window.api.onEditEvent((event) => {
      if (event.jobId === editIdRef.current) applyEditEvent(event)
      else if (editIdRef.current === null) earlyEdit.current.set(event.jobId, event)
    })
  }, [applyEditEvent])

  // "Make my video" on the edit path. Runs from the click, so it can't start twice.
  async function startEditJob() {
    setEditError('')
    // A failed edit before this one still has its id here: clear it, so early events are kept
    editIdRef.current = null
    setEditStarting(true)
    earlyEdit.current.clear()
    try {
      // Subtitles add their steps: the speech model only the first time
      const model = editDraft.subtitles.on ? await window.api.speechModel().catch(() => ({ ready: true })) : null
      const { jobId } = await window.api.startEdit(editRequest(editDraft))
      editIdRef.current = jobId
      // The editor already made the cuts and placed the sounds, so only reading and saving
      setEditSteps([
        'reading',
        ...(model && !model.ready ? (['speech-model'] as const) : []),
        ...(model ? (['subtitles'] as const) : []),
        'saving'
      ])
      setEditEvent({ jobId, stage: 'working', step: 'reading', progress: 0 })
      setScreen('edit-generating')
      const early = earlyEdit.current.get(jobId)
      if (early) applyEditEvent(early)
    } catch (error) {
      setEditError(cleanError(error))
    } finally {
      setEditStarting(false)
      earlyEdit.current.clear()
    }
  }

  function cancelEditJob() {
    const id = editIdRef.current
    if (id) window.api.cancelEdit(id).catch(() => {})
    editIdRef.current = null
    setStopped(true)
    setScreen('edit-editor')
  }

  return { editEvent, editSteps, editStarting, editError, setEditError, unfinishedEdit, startEditJob, cancelEditJob }
}
