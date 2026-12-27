import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clipsFromKeep, deleteClip, MAX_AUDIO_CLIPS, MAX_VIDEO_CLIPS, splitAudio, splitVideo, type TextClip } from '../../../shared/timeline'
import { Button } from '../components/Button'
import { StoppedNote } from '../components/CancelButton'
import { ScreenTitle } from '../components/ScreenTitle'
import { newTextClip } from '../components/TextPanel'
import { Timeline } from '../components/Timeline'
import type { Selection } from '../components/TimelineTracks'
import { cleanError, newId, type EditDraft, type EditorTab, type EditorTimeline } from '../data'
import { EditorPanel } from '../editor/EditorPanel'
import { EditorPreview, type EditorNote } from '../editor/EditorPreview'
import { EditorToolbar } from '../editor/EditorToolbar'
import { useEditorKeys } from '../editor/useEditorKeys'
import { useEditorSounds } from '../editor/useEditorSounds'
import { useOpen } from '../editor/useOpen'
import { usePlayback } from '../editor/usePlayback'
import { clock } from '../editorMedia'

type Props = {
  draft: EditDraft
  onChange: (changes: Partial<EditDraft>) => void
  onBack: () => void
  // "Save my video"
  onExport: () => void
  // True while the save is starting
  starting?: boolean
  // Why it couldn't start, in plain words
  error?: string
  // True right after the user stopped a save
  stopped?: boolean
  // True when an ElevenLabs key is saved in Settings (for the AI voice)
  hasElevenLabsKey: boolean
  onOpenSettings: () => void
  // The Wrenn watermark on the last second: the same setting as on the Settings page
  watermark: boolean
  onChangeWatermark: (on: boolean) => Promise<void>
  // Undo and redo (see editHistory.ts)
  onUndo: () => void
  onRedo: () => void
  // The next change is its own Undo step (adding or deleting text, not part of typing or a drag)
  onNewStep?: () => void
  canUndo: boolean
  canRedo: boolean
}

// "Edit my video", step 2: a simple editor. Preview on top, the side panel next to it,
// and the timeline under both. The preview plays the original file and jumps over the cut parts.
//
// This file holds the edit itself (cuts, text, undo) and puts the parts together. The parts are in
// editor/: playback, sounds, keyboard, and the preview, tools and side panel.
export function Editor({ draft, onChange, onBack, onExport, starting = false, error = '', stopped = false, hasElevenLabsKey, onOpenSettings, watermark, onChangeWatermark, onUndo, onRedo, onNewStep = () => {}, canUndo, canRedo }: Props) {
  const timeline = draft.timeline as EditorTimeline
  const probe = draft.probe!
  const playback = usePlayback(draft, timeline)
  const { total, time, playing, latest, videoRef, seek, pause, togglePlay } = playback
  const open = useOpen()
  const rootRef = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<Selection | null>(null)
  // The text being typed in right on the video (it's picked too)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [tab, setTabState] = useState<EditorTab>(draft.view.tab)
  function setTab(next: EditorTab): void {
    setTabState(next)
    onChange({ view: { tab: next, time: latest.current.time } })
  }
  // What just happened, read out by screen readers too ("Split at 0:03.2")
  const [status, setStatus] = useState<EditorNote | null>(null)
  const noteId = useRef(0)
  // The note on the preview goes away by itself after a few seconds
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(null), 3000)
    return () => clearTimeout(timer)
  }, [status])
  const [problem, setProblem] = useState('')
  const [findingPauses, setFindingPauses] = useState(false)

  // Remember the playhead when it stops moving, so the edit opens there next time
  const tabRef = useRef(tab)
  tabRef.current = tab
  const savedTime = draft.view.time
  useEffect(() => {
    if (playing || Math.abs(time - savedTime) < 0.01) return
    const timer = setTimeout(() => onChange({ view: { tab: tabRef.current, time } }), 400)
    return () => clearTimeout(timer)
  }, [time, playing, savedTime, onChange])

  const setTimeline = useCallback((next: EditorTimeline) => onChange({ timeline: next }), [onChange])

  function say(message: string) {
    setProblem('')
    setStatus({ text: message, id: ++noteId.current })
  }

  function fail(message: string) {
    setProblem(message)
    setStatus(null)
  }

  // Adding, splitting and deleting are their own Undo step, even right after another change
  function setOwnStep(next: EditorTimeline) {
    onNewStep()
    setTimeline(next)
    onNewStep()
  }

  const sounds = useEditorSounds({ timeline, playback, open, setOwnStep, setSelected, say, fail })
  // Saving is starting, or something is on its way to the timeline: the tools wait
  const busy = starting || sounds.busy

  // Splits the picked sound, or the video when no sound is picked
  function split() {
    if (selected?.track === 'voice' || selected?.track === 'sound') {
      const clips = timeline[selected.track]
      if (clips.length >= MAX_AUDIO_CLIPS) {
        say('That is as many sounds as Wrenn can save. Delete some first.')
        return
      }
      const next = splitAudio(clips, selected.id, time, newId)
      if (next === clips) {
        say('Move the playhead inside the picked sound to split it.')
        return
      }
      setOwnStep({ ...timeline, [selected.track]: next })
      say(`Sound split at ${clock(time)}.`)
      return
    }
    if (timeline.video.length >= MAX_VIDEO_CLIPS) {
      say('That is as many pieces as Wrenn can save. Delete some first.')
      return
    }
    const next = splitVideo(timeline.video, time, newId)
    if (next === timeline.video) {
      say('Move the playhead inside a piece to split it.')
      return
    }
    setOwnStep({ ...timeline, video: next })
    say(`Split at ${clock(time)}.`)
  }

  function removeSelected() {
    if (!selected) {
      say('Pick a piece on the timeline first.')
      return
    }
    if (selected.track === 'video') {
      const next = deleteClip(timeline.video, selected.id)
      if (next === timeline.video) {
        say('The last piece stays. Trim it instead.')
        return
      }
      setOwnStep({ ...timeline, video: next })
      say('Piece deleted.')
    } else if (selected.track === 'text') {
      deleteText(selected.id)
      return
    } else {
      // Its preview address stays alive: Undo can bring the sound back
      setOwnStep({ ...timeline, [selected.track]: timeline[selected.track].filter((c) => c.id !== selected.id) })
      say('Sound deleted.')
    }
    setSelected(null)
  }

  // Undo and redo: the picked piece may be gone after, so nothing stays picked
  function undo() {
    if (!canUndo) return say('Nothing to undo.')
    deselect()
    onUndo()
    say('Undone.')
  }
  function redo() {
    if (!canRedo) return say('Nothing to redo.')
    deselect()
    onRedo()
    say('Redone.')
  }

  function deselect() {
    setSelected(null)
    setEditingText(null)
  }

  // Text on the video: a new one goes in at the playhead, picked and ready to type into.
  // Adding and deleting are their own Undo steps, apart from the typing and dragging around them.
  function addText() {
    const clip = newTextClip(latest.current.time, total)
    onNewStep()
    setTimeline({ ...latest.current.timeline, text: [...(latest.current.timeline.text ?? []), clip] })
    onNewStep()
    setSelected({ track: 'text', id: clip.id })
    setEditingText(clip.id)
    if (latest.current.playing) pause()
  }
  function changeText(clip: TextClip) {
    const tl = latest.current.timeline
    setTimeline({ ...tl, text: (tl.text ?? []).map((c) => (c.id === clip.id ? clip : c)) })
  }
  function deleteText(id: string) {
    const tl = latest.current.timeline
    onNewStep()
    setTimeline({ ...tl, text: (tl.text ?? []).filter((c) => c.id !== id) })
    onNewStep()
    deselect()
    say('Text deleted.')
  }

  useEditorKeys({ togglePlay, split, removeSelected, deselect, undo, redo, busy }, rootRef, videoRef)

  // "Cut pauses": Wrenn's automatic cuts as a starting point the user can fix
  async function cutPauses() {
    setFindingPauses(true)
    say('Finding pauses...')
    try {
      const keep = await window.api.editPauses(draft.videoPath)
      // They left the editor: the edit may have changed since, or be about another video
      if (!open.current) return
      const cuts =
        keep.length - 1 + (keep[0] && keep[0].start > 0.01 ? 1 : 0) + (keep.length && keep[keep.length - 1].end < probe.duration - 0.01 ? 1 : 0)
      if (cuts === 0) {
        say('No long pauses found.')
        return
      }
      pause()
      // Back to the start: usePlayback moves the preview once the new pieces are in
      playback.rewind()
      setOwnStep({ ...latest.current.timeline, video: clipsFromKeep(keep, newId) })
      setSelected(null)
      say(`Cut ${cuts} ${cuts === 1 ? 'pause' : 'pauses'}. Fix any cut by hand on the timeline.`)
    } catch (e) {
      fail(cleanError(e))
    } finally {
      setFindingPauses(false)
    }
  }

  function changeWatermark(on: boolean) {
    setProblem('')
    void onChangeWatermark(on).catch(() => setProblem("Wrenn couldn't save that. Try again."))
  }

  // The editor fills the window, like a video app: the preview gets the height that's left
  // after the title, the tools and the timeline, so everything (and Save) is on one screen.
  const [fitHeight, setFitHeight] = useState<number>()
  useLayoutEffect(() => {
    function fit() {
      const el = rootRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      // 16px for the space under the screen. Small windows scroll instead of squashing it.
      setFitHeight(Math.max(560, Math.floor(window.innerHeight - top - 16)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  return (
    <div ref={rootRef} className="mx-auto flex w-full max-w-[1160px] flex-col" style={{ height: fitHeight }}>
      <div className="mb-md flex items-center justify-between gap-md">
        <ScreenTitle title="Edit your video" onBack={onBack} compact />
        {/* Save sits top right, where video apps keep it */}
        <div className="flex shrink-0 items-center gap-md">
          <p className="text-[0.9375rem] text-navy-body tabular-nums">Your video: {clock(total)}</p>
          {/* aria-disabled while it starts, so the button keeps keyboard focus if the save can't start */}
          <Button
            onClick={() => !starting && onExport()}
            disabled={sounds.busy}
            aria-disabled={starting || undefined}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
          >
            {starting ? 'Starting...' : 'Save my video'}
          </Button>
        </div>
      </div>

      {stopped && <StoppedNote />}
      {error && (
        <p role="alert" className="mb-sm text-[0.9375rem] font-semibold text-error">
          {error}
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-lg">
        {/* Preview and its controls */}
        <div className="flex min-w-0 flex-1 flex-col gap-sm">
          <EditorPreview
            playback={playback}
            timeline={timeline}
            probe={probe}
            selected={selected}
            setSelected={setSelected}
            editingText={editingText}
            setEditingText={setEditingText}
            deselect={deselect}
            changeText={changeText}
            deleteText={deleteText}
            note={problem ? null : status}
          />
          <EditorToolbar
            playing={playing}
            time={time}
            total={total}
            togglePlay={togglePlay}
            undo={undo}
            redo={redo}
            split={split}
            removeSelected={removeSelected}
            cutPauses={cutPauses}
            canUndo={canUndo}
            canRedo={canRedo}
            canDelete={!!selected}
            canCutPauses={probe.hasAudio}
            findingPauses={findingPauses}
            busy={busy}
          />

          {playback.noPreview && (
            <p role="alert" className="text-[0.9375rem] font-semibold text-error">
              Wrenn can't show this video here. You can still cut it and save it. To see it while you edit, use an MP4.
            </p>
          )}
          {/* What just happened (or what went wrong), only when there's something to say */}
          {problem && (
            <p role="alert" className="text-[0.9375rem] font-semibold text-error">
              {problem}
            </p>
          )}
        </div>

        <EditorPanel
          tab={tab}
          setTab={setTab}
          draft={draft}
          timeline={timeline}
          probe={probe}
          onChange={onChange}
          setTimeline={setTimeline}
          sounds={sounds}
          addText={addText}
          starting={starting}
          busy={busy}
          hasElevenLabsKey={hasElevenLabsKey}
          onOpenSettings={onOpenSettings}
          watermark={watermark}
          changeWatermark={changeWatermark}
        />
      </div>

      <div className="mt-md shrink-0" data-editor-keys>
        <Timeline
          timeline={timeline}
          fileLength={probe.duration}
          time={time}
          selected={selected}
          onSelect={setSelected}
          onSeek={seek}
          onChange={setTimeline}
        />
      </div>

      {/* The sounds play along in the preview (hidden players, one per clip) */}
      {[...timeline.voice, ...timeline.sound].map((clip) => (
        <audio
          key={clip.id}
          src={clip.url || undefined}
          preload="auto"
          ref={(el) => {
            if (el) playback.audioEls.current.set(clip.id, el)
            else playback.audioEls.current.delete(clip.id)
          }}
        />
      ))}
    </div>
  )
}
