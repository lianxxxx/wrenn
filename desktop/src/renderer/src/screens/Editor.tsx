import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  audioEnd,
  clipsFromKeep,
  deleteClip,
  locate,
  MAX_AUDIO_CLIPS,
  MAX_VIDEO_CLIPS,
  playbackStep,
  splitAudio,
  splitVideo,
  timelineLength,
  toTimeline,
  type TextClip
} from '../../../shared/timeline'
import { Button } from '../components/Button'
import { StoppedNote } from '../components/CancelButton'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { ScreenTitle } from '../components/ScreenTitle'
import { SubtitleOptions } from '../components/SubtitleOptions'
import { Timeline } from '../components/Timeline'
import type { Selection } from '../components/TimelineTracks'
import { newTextClip, TextPanel } from '../components/TextPanel'
import { TextOnVideo } from '../components/TextOnVideo'
import { MoreIcon, MusicIcon, SubtitlesIcon, TextIcon, VoiceIcon } from '../components/EditorIcons'
import { HandCircle } from '../components/HandCircle'
import { Toggle } from '../components/Toggle'
import { PhoneOverlay } from '../components/PhoneOverlay'
import { zoneShapeFor } from '../../../shared/safeZones'
import {
  aiVoiceChoices,
  cleanError,
  editLooks,
  newId,
  sizes,
  songTypes,
  vibes,
  type EditDraft,
  type EditorClip,
  type EditorTab,
  type EditorTimeline,
  type EditSounds
} from '../data'
import { AiVoicePanel } from '../components/AiVoicePanel'
import { DEFAULT_AI_VOICE } from '../../../shared/voices'
import { clock, micError, readLength, startRecording, textShows, type Recorder } from '../editorMedia'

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

// Small pill buttons for the bar under the preview and the side panel. The shape is shared,
// each look sets its own border and text color once (so a button never gets two of them).
const TOOL_SHAPE =
  'press inline-flex cursor-pointer items-center gap-xs rounded-pill border-2 px-md py-xs text-[0.9375rem] font-semibold disabled:cursor-not-allowed disabled:opacity-40'
// Outline: most buttons
const TOOL = `${TOOL_SHAPE} border-navy text-navy`
// Red: Stop while recording
const TOOL_RECORDING = `${TOOL_SHAPE} border-red bg-red text-white`

// The player bar's tools: a round icon button, quiet until hovered. Its name and key show as a
// small tip above it on hover and on keyboard focus (the icon alone says less than words).
function IconTool({ name, tip, keys, onClick, disabled, children }: { name: string; tip: string; keys?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  const tipId = useId()
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={name}
        aria-describedby={tipId}
        aria-keyshortcuts={keys}
        className="press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-line text-navy transition-colors duration-150 hover:bg-sky-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:hover:bg-teal/25"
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

// A heading and its controls inside a side panel tab
function SubSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-sm border-t-2 border-line pt-md first:border-t-0 first:pt-0">
      <h3 className="text-[0.9375rem] font-semibold text-navy">{title}</h3>
      {children}
    </section>
  )
}

// The side panel's tabs, like a video app's tool tabs: one thing at a time
type PanelTab = EditorTab
const PANEL_TABS: { id: PanelTab; name: string; icon: ReactNode }[] = [
  { id: 'voice', name: 'Voice', icon: <VoiceIcon /> },
  { id: 'music', name: 'Music', icon: <MusicIcon /> },
  { id: 'text', name: 'Text', icon: <TextIcon /> },
  { id: 'subtitles', name: 'Subtitles', icon: <SubtitlesIcon /> },
  { id: 'more', name: 'More', icon: <MoreIcon /> }
]

// The button that folds and opens the side panel. Same round style as the main sidebar's menu button
const PANEL_TOGGLE =
  'press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-navy-body hover:bg-navy/5 hover:text-navy'
// A box with a column on the right: "the side panel"
const PANEL_ICON = (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M15 4v16" />
  </svg>
)

// A short pick-one list: one row per choice, the name and its hint on one line
function CompactChoice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange
}: {
  legend: string
  name: string
  value: T
  options: { id: T; name: string; hint?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="flex flex-col gap-xs">
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => (
        <label key={o.id} className="relative cursor-pointer">
          <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="peer sr-only" />
          <span className="flex items-center gap-sm rounded-md border-2 border-line px-sm py-xs transition-colors duration-150 hover:border-navy/25 peer-checked:border-navy peer-checked:bg-sky-soft peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal dark:peer-checked:bg-teal/25">
            <span aria-hidden className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${value === o.id ? 'border-navy' : 'border-line'}`}>
              {value === o.id && <span className="size-2 rounded-full bg-navy" />}
            </span>
            <span className="text-[0.9375rem] font-semibold text-navy">{o.name}</span>
            {o.hint && <span className="ml-auto truncate text-[0.8125rem] text-navy-body">{o.hint}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

// A volume slider, 0 to 100%
function Volume({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const percent = Math.round(value * 100)
  return (
    <label className="flex flex-col gap-xs">
      <span className="flex justify-between text-[0.9375rem] font-semibold text-navy">
        {label}
        <span className="font-medium text-navy-body tabular-nums">{percent}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        aria-valuetext={`${percent}%`}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full accent-teal"
      />
    </label>
  )
}

// A hidden file input opened by a button
function FileButton({ label, accept, onFile, disabled }: { label: string; accept: string; onFile: (f: File) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={TOOL} onClick={() => input.current?.click()} disabled={disabled}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </>
  )
}

// Where typing happens (the editor's keys stay out of it)
const TEXT_BOX =
  'textarea, select, [contenteditable="true"], input:not([type="radio"], [type="checkbox"], [type="range"], [type="color"], [type="file"])'

const selectClass =
  'w-full rounded-sm border-2 border-line bg-card px-sm py-xs text-base text-navy outline-none focus:border-teal'

// "Edit my video", step 2: a simple editor. Preview on top, the side panel next to it,
// and the timeline under both. The preview plays the original file and jumps over the cut parts.
export function Editor({ draft, onChange, onBack, onExport, starting = false, error = '', stopped = false, hasElevenLabsKey, onOpenSettings, watermark, onChangeWatermark, onUndo, onRedo, onNewStep = () => {}, canUndo, canRedo }: Props) {
  const timeline = draft.timeline as EditorTimeline
  const probe = draft.probe!
  const total = timelineLength(timeline.video)

  // Opens where the user left it (the tab and the playhead are saved with the edit)
  const [time, setTime] = useState(() => Math.min(draft.view.time, total))
  const [playing, setPlaying] = useState(false)
  // Phone view: an outline of a phone app's buttons and caption, for tall videos only
  const zoneShape = zoneShapeFor(probe.width, probe.height)
  const [phoneView, setPhoneView] = useState(false)
  const [selected, setSelected] = useState<Selection | null>(null)
  // The text being typed in right on the video (it's picked too)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [tab, setTabState] = useState<PanelTab>(draft.view.tab)
  function setTab(next: PanelTab): void {
    setTabState(next)
    onChange({ view: { tab: next, time: latest.current.time } })
  }
  // The side panel can fold into a thin strip of icons, so the preview gets more room
  const [panelOpen, setPanelOpen] = useState(true)
  // What just happened, read out by screen readers too ("Split at 0:03.2")
  const [status, setStatus] = useState('')
  // The note on the preview goes away by itself after a few seconds
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 3000)
    return () => clearTimeout(timer)
  }, [status])
  const [problem, setProblem] = useState('')
  const [findingPauses, setFindingPauses] = useState(false)
  const [sounds, setSounds] = useState<EditSounds | null>(null)
  const [song, setSong] = useState('')
  const [effect, setEffect] = useState('')
  const [recording, setRecording] = useState<{ recorder: Recorder; at: number; started: number } | null>(null)
  const [recordSeconds, setRecordSeconds] = useState(0)
  // Waiting for the microphone to start, and saving a finished recording
  const askingMic = useRef(false)
  const [savingRecording, setSavingRecording] = useState(false)
  // The AI voice: what it says, who says it, and true while ElevenLabs reads it
  const [voiceText, setVoiceText] = useState('')
  const [aiVoice, setAiVoice] = useState(DEFAULT_AI_VOICE)
  const [makingVoice, setMakingVoice] = useState(false)
  // False once the editor closed: an answer that comes back after that must not touch the edit
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])

  // Saving is starting, or something is on its way to the timeline: the tools wait
  const busy = starting || !!recording || savingRecording || makingVoice

  const videoRef = useRef<HTMLVideoElement>(null)
  // The preview's box, so it can go full screen with its button
  const previewRef = useRef<HTMLDivElement>(null)
  const [fullScreen, setFullScreen] = useState(false)
  // True when this computer can't play the video (saving still works: ffmpeg reads more kinds)
  const [noPreview, setNoPreview] = useState(false)
  useEffect(() => {
    const update = (): void => setFullScreen(document.fullscreenElement === previewRef.current && !!previewRef.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function toggleFullScreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void previewRef.current?.requestFullscreen()
  }
  const rootRef = useRef<HTMLDivElement>(null)
  const audioEls = useRef(new Map<string, HTMLAudioElement>())
  // The piece the preview is in, and the newest values for the play loop
  const pieceRef = useRef(0)
  const latest = useRef({ timeline, time, playing })
  latest.current = { timeline, time, playing }

  // The user's video, played straight from their disk (no copy, no re-encode)
  // The preview's link to the video file. Made and freed in the same effect, so React's
  // double run in dev mode can't free a link that's still in use.
  // A saved edit (or a video from Your videos) plays from its wrenn-media:// address instead.
  const [videoUrl, setVideoUrl] = useState(draft.videoUrl)
  useEffect(() => {
    if (draft.videoUrl) return setVideoUrl(draft.videoUrl)
    const file = draft.video[0]
    if (!file) return setVideoUrl('')
    const url = URL.createObjectURL(file)
    setVideoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [draft.video, draft.videoUrl])

  // Remember the playhead when it stops moving, so the edit opens there next time
  const tabRef = useRef(tab)
  tabRef.current = tab
  const savedTime = draft.view.time
  useEffect(() => {
    if (playing || Math.abs(time - savedTime) < 0.01) return
    const timer = setTimeout(() => onChange({ view: { tab: tabRef.current, time } }), 400)
    return () => clearTimeout(timer)
  }, [time, playing, savedTime, onChange])

  // Wrenn's songs and sound effects for the Music and sound section
  useEffect(() => {
    window.api
      .editSounds()
      .then((list) => {
        setSounds(list)
        setSong(list.songs[0]?.file ?? '')
        setEffect(list.effects[0]?.file ?? '')
      })
      .catch(() => setSounds({ songs: [], effects: [] }))
  }, [])

  const setTimeline = useCallback(
    (next: EditorTimeline) => onChange({ timeline: next }),
    [onChange]
  )

  // Sounds play along with the video: each one plays while the playhead is over it
  const syncAudio = useCallback((t: number, isPlaying: boolean) => {
    const tl = latest.current.timeline
    const voiceOn = tl.voice.some((c) => t >= c.at && t < audioEnd(c))
    for (const clip of [...tl.voice, ...tl.sound]) {
      const el = audioEls.current.get(clip.id)
      if (!el) continue
      const inside = t >= clip.at && t < audioEnd(clip)
      if (isPlaying && inside) {
        const want = clip.start + (t - clip.at)
        if (el.paused || Math.abs(el.currentTime - want) > 0.3) el.currentTime = want
        const level = clip.kind === 'voice' ? tl.volume.voice : tl.volume.sound * (tl.duck && voiceOn ? 0.4 : 1)
        el.volume = Math.min(1, level)
        if (el.paused) el.play().catch(() => {})
      } else if (!el.paused) {
        el.pause()
      }
    }
  }, [])

  // Move the playhead (and the preview) to a time on the timeline
  const seek = useCallback(
    (t: number) => {
      const tl = latest.current.timeline
      const end = timelineLength(tl.video)
      const clamped = Math.min(end, Math.max(0, t))
      const at = locate(tl.video, clamped)
      if (at && videoRef.current) {
        pieceRef.current = at.index
        videoRef.current.currentTime = at.source
      }
      setTime(clamped)
      syncAudio(clamped, latest.current.playing)
    },
    [syncAudio]
  )

  const pause = useCallback(() => {
    videoRef.current?.pause()
    setPlaying(false)
    latest.current.playing = false
    syncAudio(latest.current.time, false)
  }, [syncAudio])

  const play = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    const end = timelineLength(latest.current.timeline.video)
    // From the start when at the end. Always seek first, so the preview is in the right piece.
    seek(latest.current.time >= end - 0.05 ? 0 : latest.current.time)
    v.play().catch(() => {
      // The video can't play at all: don't sit there saying "Pause"
      if (v.error) pause()
    })
    setPlaying(true)
    latest.current.playing = true
  }, [seek, pause])

  const togglePlay = useCallback(() => (latest.current.playing ? pause() : play()), [pause, play])

  // While playing: follow the video, jump over cut parts, keep the sounds in step
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = (): void => {
      const v = videoRef.current
      const tl = latest.current.timeline
      if (v) {
        const step = playbackStep(tl.video, pieceRef.current, v.currentTime)
        // The file can say it's a bit longer than the picture really is: the player stops first
        const lastPiece = pieceRef.current >= tl.video.length - 1
        if ('ended' in step || (lastPiece && (v.ended || v.currentTime >= v.duration - 0.03))) {
          pause()
          setTime(timelineLength(tl.video))
          return
        }
        if (step.seek !== undefined) {
          pieceRef.current = step.index
          v.currentTime = step.seek
        }
        const t = toTimeline(tl.video, pieceRef.current, step.seek ?? v.currentTime)
        latest.current.time = t
        setTime(t)
        syncAudio(t, true)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, pause, syncAudio])

  // The video's own sound level follows its slider (the preview can't go over 100%)
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = Math.min(1, timeline.volume.video)
  }, [timeline.volume.video])

  // The pieces changed (split, trim, delete, Cut pauses): find the playhead's piece again,
  // so the preview never plays from an old piece
  useEffect(() => {
    const at = locate(timeline.video, Math.min(latest.current.time, timelineLength(timeline.video)))
    if (!at) return
    pieceRef.current = at.index
    if (videoRef.current) videoRef.current.currentTime = at.source
  }, [timeline.video])

  // A piece got shorter or was deleted: keep the playhead inside the video
  useEffect(() => {
    if (time > total) seek(total)
  }, [time, total, seek])

  function say(message: string) {
    setProblem('')
    setStatus(message)
  }

  // Adding, splitting and deleting are their own Undo step, even right after another change
  function setOwnStep(next: EditorTimeline) {
    onNewStep()
    setTimeline(next)
    onNewStep()
  }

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

  // Keyboard: Space plays and pauses, S splits, Delete removes the picked piece.
  // S and Delete only work from the timeline, the tools bar or the page itself, never while
  // you're in the side panel (a Delete there must not take out a piece of your video).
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

  const keys = useRef({ togglePlay, split, removeSelected, deselect, undo, redo, busy: false })
  keys.current = { togglePlay, split, removeSelected, deselect, undo, redo, busy }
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
  }, [])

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
      // Back to the start: the effect above moves the preview once the new pieces are in
      latest.current.time = 0
      setTime(0)
      setOwnStep({ ...latest.current.timeline, video: clipsFromKeep(keep, newId) })
      setSelected(null)
      say(`Cut ${cuts} ${cuts === 1 ? 'pause' : 'pauses'}. Fix any cut by hand on the timeline.`)
    } catch (e) {
      setProblem(cleanError(e))
      setStatus('')
    } finally {
      setFindingPauses(false)
    }
  }

  // Where a new sound goes: the playhead, or the start when the video just played to its end
  // (a sound placed at the very end would never be heard)
  function soundSpot(): number {
    const now = latest.current.time
    return now >= total - 0.05 ? 0 : now
  }

  // No room for one more sound: says so, before the user records or waits for anything
  function trackFull(track: 'voice' | 'sound'): boolean {
    if (latest.current.timeline[track].length < MAX_AUDIO_CLIPS) return false
    say('That is as many sounds as Wrenn can save. Delete some first.')
    return true
  }

  // Add a sound clip to the Voice or the Music and sound track
  function addClip(track: 'voice' | 'sound', clip: Omit<EditorClip, 'id'>) {
    const full = { ...clip, id: newId() }
    const tl = latest.current.timeline
    setOwnStep({ ...tl, [track]: [...tl[track], full] })
    setSelected({ track, id: full.id })
  }

  // A sound file from this computer, or one of Wrenn's, placed at "at"
  async function placeFile(
    track: 'voice' | 'sound',
    kind: EditorClip['kind'],
    file: string,
    name: string,
    url: string,
    at: number,
    fit: boolean
  ) {
    try {
      const length = await readLength(url)
      if (!open.current) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        return
      }
      // Songs stop at the end of the video; effects and voices play whole
      const end = fit ? Math.max(Math.min(length, total - at), Math.min(length, 0.5)) : length
      addClip(track, { kind, file, name, url, at, start: 0, end, length })
      say(`${name} added at ${clock(at)}.`)
    } catch (e) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      setProblem(cleanError(e))
      setStatus('')
    }
  }

  function addOwnFile(track: 'voice' | 'sound', file: File) {
    if (trackFull(track)) return
    const at = track === 'sound' && !timeline.sound.some((c) => c.kind === 'music') ? 0 : soundSpot()
    void placeFile(track, track === 'voice' ? 'voice' : 'music', window.api.getPathForFile(file), file.name, URL.createObjectURL(file), at, track === 'sound')
  }

  function addSong() {
    const picked = sounds?.songs.find((s) => s.file === song)
    if (!picked || trackFull('sound')) return
    const at = timeline.sound.some((c) => c.kind === 'music') ? soundSpot() : 0
    void placeFile('sound', 'music', picked.file, picked.name, picked.url, at, true)
  }

  function addEffect() {
    const picked = sounds?.effects.find((s) => s.file === effect)
    if (picked && !trackFull('sound')) void placeFile('sound', 'sfx', picked.file, picked.name, picked.url, soundSpot(), false)
  }

  // The AI voice reads the typed text, and the clip goes where the playhead was
  async function makeVoice() {
    if (trackFull('voice')) return
    const at = soundSpot()
    const name = aiVoiceChoices.find((v) => v.id === aiVoice)?.name ?? 'AI voice'
    setProblem('')
    setMakingVoice(true)
    say('Making the voice...')
    try {
      const { path, data } = await window.api.speakText(voiceText, aiVoice)
      if (!open.current) return
      const count = latest.current.timeline.voice.filter((c) => c.name.startsWith(`${name} `)).length + 1
      await placeFile('voice', 'voice', path, `${name} ${count}`, URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' })), at, false)
    } catch (e) {
      setProblem(cleanError(e))
      setStatus('')
    } finally {
      setMakingVoice(false)
    }
  }

  // Record a voiceover from the playhead. The video plays (muted) so you can talk over it.
  async function toggleRecording() {
    if (recording) {
      const { recorder, at } = recording
      setRecording(null)
      setSavingRecording(true)
      pause()
      if (videoRef.current) videoRef.current.muted = false
      try {
        const { blob, seconds } = await recorder.stop()
        const path = await window.api.saveRecording(new Uint8Array(await blob.arrayBuffer()))
        if (!open.current) return
        const count = latest.current.timeline.voice.filter((c) => c.name.startsWith('Recording')).length + 1
        addClip('voice', { kind: 'voice', file: path, name: `Recording ${count}`, url: URL.createObjectURL(blob), at, start: 0, end: seconds, length: seconds })
        say(`Recording ${count} added at ${clock(at)}.`)
      } catch (e) {
        setProblem(cleanError(e))
        setStatus('')
      } finally {
        setSavingRecording(false)
      }
      return
    }
    // The microphone takes a moment to start. A second click must not start a second one.
    if (askingMic.current || trackFull('voice')) return
    askingMic.current = true
    say('Turning on the microphone...')
    try {
      const recorder = await startRecording()
      // They left while it was starting: turn it off again
      if (!open.current) {
        recorder.cancel()
        return
      }
      // At the end, play() starts over from 0, so the recording starts there too
      setRecording({ recorder, at: soundSpot(), started: performance.now() })
      setRecordSeconds(0)
      say('Recording. Press Stop when you are done.')
      if (videoRef.current) videoRef.current.muted = true
      play()
    } catch (e) {
      setProblem(micError(e))
      setStatus('')
    } finally {
      askingMic.current = false
    }
  }

  // The recording timer, and stop the microphone if the screen closes mid-recording
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => setRecordSeconds((performance.now() - recording.started) / 1000), 200)
    return () => clearInterval(timer)
  }, [recording])
  const recordingRef = useRef(recording)
  recordingRef.current = recording
  useEffect(() => () => recordingRef.current?.recorder.cancel(), [])

  const vol = (changes: Partial<EditorTimeline['volume']>) =>
    setTimeline({ ...timeline, volume: { ...timeline.volume, ...changes } })

  const stills = new Map(probe.looks.map((l) => [l.id, l.still]))
  const sizeOptions = [
    { id: 'keep' as const, name: 'As it is', hint: `${probe.width} x ${probe.height}` },
    ...sizes.map((s) => ({ id: s.id, name: `${s.name} ${s.ratio}`, hint: s.hint })),
    { id: 'all' as const, name: 'All 4 sizes', hint: 'One video for each size' }
  ]
  // The text on screen at the playhead (the preview shows it)
  const shownText = (timeline.text ?? []).filter((c) => textShows(c, time, total) && c.text.trim())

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
          <Button onClick={onExport} disabled={busy}>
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
          <div
            ref={previewRef}
            className={`relative flex min-h-[140px] flex-1 items-center justify-center overflow-hidden bg-ink ${fullScreen ? '' : 'rounded-lg border-2 border-line'}`}
          >
            <video
              ref={videoRef}
              // No address yet (the file is still being opened): no src, rather than an empty one
              src={videoUrl || undefined}
              preload="auto"
              playsInline
              aria-label="Preview of your video"
              // Show the frame at the saved playhead once the video can seek
              onLoadedMetadata={() => {
                setNoPreview(false)
                seek(latest.current.time)
              }}
              onError={() => setNoPreview(true)}
              className="h-full w-full object-contain"
              // A click on the picture lets go of a picked text, or else plays and pauses
              onClick={() => (selected?.track === 'text' ? deselect() : togglePlay())}
            />
            {phoneView && zoneShape && <PhoneOverlay shape={zoneShape} width={probe.width} height={probe.height} />}
            {/* The text on screen, right where the saved video shows it: pick, type and drag it here */}
            <TextOnVideo
              clips={timeline.text ?? []}
              time={time}
              total={total}
              width={probe.width}
              height={probe.height}
              selectedId={selected?.track === 'text' ? selected.id : null}
              editingId={editingText}
              onSelect={(id) => {
                setSelected(id ? { track: 'text', id } : null)
                if (id !== editingText) setEditingText(null)
              }}
              onEdit={(id) => {
                if (id) setSelected({ track: 'text', id })
                setEditingText(id)
              }}
              onChange={changeText}
              onDelete={deleteText}
            />
            {/* At the top, unless text is showing there: then at the bottom, so it never covers it */}
            <p aria-live="polite" className={`pointer-events-none absolute inset-x-0 flex justify-center ${shownText.some((c) => c.y < 0.3) ? 'bottom-sm' : 'top-sm'}`}>
              {status && !problem && (
                <span className="rounded-pill bg-[#023047]/75 px-md py-xs text-[0.8125rem] font-semibold text-white">{status}</span>
              )}
            </p>
            {/* Paused: a big play sign in the middle, so it's clear (and clickable). Not over text in the middle. */}
            {!playing && !editingText && !shownText.some((c) => Math.abs(c.y - 0.5) < 0.18 && Math.abs(c.x - 0.5) < 0.25) && (
              <button
                type="button"
                onClick={togglePlay}
                aria-hidden
                tabIndex={-1}
                className="press absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#023047]/70 text-white hover:bg-[#023047]/90"
              >
                <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden>
                  <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
                </svg>
              </button>
            )}
            {fullScreen ? (
              // Full screen: its own small bar, since the editor's tools are hidden
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-md bg-[#023047]/70 px-lg py-sm text-white">
                <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} className="press flex size-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/15">
                  <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
                    {playing ? (<><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></>) : (<path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />)}
                  </svg>
                </button>
                <span className="text-[0.9375rem] font-semibold tabular-nums">
                  {clock(time)} / {clock(total)}
                </span>
                <button type="button" onClick={toggleFullScreen} aria-label="Exit full screen" title="Exit full screen (Esc)" className="press ml-auto flex size-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/15">
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {fullScreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
              </svg>
                </button>
              </div>
            ) : (
              // The player's own round buttons, bottom right: Phone view (tall videos) and Full screen
              <div className="absolute right-sm bottom-sm flex items-center gap-xs">
                {zoneShape && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={phoneView}
                    aria-label="Phone view"
                    title="Phone view: see what a phone app's buttons and caption cover"
                    onClick={() => setPhoneView(!phoneView)}
                    className={`press flex size-10 cursor-pointer items-center justify-center rounded-full text-white ${phoneView ? 'bg-teal hover:bg-teal/90' : 'bg-[#023047]/70 hover:bg-[#023047]/90'}`}
                  >
                    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <rect x="6" y="2" width="12" height="20" rx="3" />
                      <path d="M11 18h2" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleFullScreen}
                  aria-label="Full screen"
                  title="Full screen"
                  className="press flex size-10 cursor-pointer items-center justify-center rounded-full bg-[#023047]/70 text-white hover:bg-[#023047]/90"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          {/* The player bar, one row: play and time on the left, the cutting tools on the right as icons.
              Each tool shows its name and key on hover and on keyboard focus. */}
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
              <IconTool name="Delete" tip="Delete (Del)" keys="Delete" onClick={removeSelected} disabled={!selected || busy}>
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
              </IconTool>
              <IconTool
                name={findingPauses ? 'Finding pauses...' : 'Cut pauses'}
                tip={findingPauses ? 'Finding pauses...' : 'Cut pauses'}
                onClick={cutPauses}
                disabled={findingPauses || !probe.hasAudio || busy}
              >
                <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
              </IconTool>
            </div>
          </div>

          {noPreview && (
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

        {/* Side panel folded: a rail like the main sidebar's small one (no box, label under the
            icon, a sky blob on the open tab). Clicking a tab opens the panel there */}
        {!panelOpen && (
          <aside className="flex w-[80px] shrink-0 flex-col items-center gap-xs" aria-label="Editor options">
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              aria-label="Show the side panel"
              title="Show the side panel"
              className={PANEL_TOGGLE}
            >
              {PANEL_ICON}
            </button>
            {PANEL_TABS.map((t) => {
              const isOpen = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id)
                    setPanelOpen(true)
                  }}
                  className={`press relative flex w-full cursor-pointer flex-col items-center gap-[2px] rounded-md px-xs py-sm text-center text-[0.75rem] font-semibold leading-tight ${isOpen ? 'text-navy' : 'text-navy-body hover:bg-navy/5 hover:text-navy'}`}
                >
                  {/* The landing page's hand-drawn circle around the open tab */}
                  {isOpen && <HandCircle className="inset-x-1 inset-y-0.5 h-[calc(100%-4px)] w-[calc(100%-8px)]" />}
                  {t.icon}
                  <span>{t.name}</span>
                </button>
              )
            })}
          </aside>
        )}

        {/* Side panel: tabs on top, one column under them, scrolls on its own */}
        {panelOpen && (
        <aside className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-lg border-2 border-line bg-card" aria-label="Editor options">
          {/* The fold button first, like the menu button before the main sidebar, then the tabs */}
          <div className="flex shrink-0 items-center gap-xs border-b-2 border-line p-sm">
          <button
            type="button"
            onClick={() => setPanelOpen(false)}
            aria-label="Hide the side panel"
            title="Hide the side panel"
            className={PANEL_TOGGLE}
          >
            {PANEL_ICON}
          </button>
          <div role="tablist" aria-label="Editor tools" className="grid min-w-0 flex-1 grid-cols-5 gap-xs">
            {PANEL_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`press relative flex cursor-pointer flex-col items-center gap-1 rounded-md px-xs py-sm text-[0.8125rem] font-semibold transition-colors duration-150 ${tab === t.id ? 'text-navy' : 'text-navy-body hover:bg-navy/5 hover:text-navy'}`}
              >
                {/* The landing page's hand-drawn circle around the open tab */}
                {tab === t.id && <HandCircle className="inset-0 h-full w-full" />}
                {t.icon}
                {t.name}
              </button>
            ))}
          </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-md">
              {tab === 'voice' && (
                <div role="tabpanel" id="panel-voice" aria-labelledby="tab-voice" className="flex flex-col gap-md">
                  <p className="text-[0.8125rem] font-medium text-navy-body">Starts at the playhead. Drag it on the timeline to move it.</p>
              <div className="flex flex-wrap gap-sm">
                <FileButton label="Upload a voiceover" accept={songTypes} onFile={(f) => addOwnFile('voice', f)} disabled={busy} />
                <button type="button" className={recording ? TOOL_RECORDING : TOOL} onClick={toggleRecording} disabled={starting || savingRecording || makingVoice}>
                  {recording ? `Stop ${clock(recordSeconds)}` : 'Record'}
                </button>
              </div>
              <SubSection title="Or let AI say it">
                <AiVoicePanel
                  text={voiceText}
                  onText={setVoiceText}
                  voice={aiVoice}
                  onVoice={setAiVoice}
                  onMake={() => void makeVoice()}
                  making={makingVoice}
                  disabled={busy}
                  hasKey={hasElevenLabsKey}
                  onOpenSettings={onOpenSettings}
                  buttonClass={TOOL}
                  selectClass={selectClass}
                />
              </SubSection>
                </div>
              )}
              {tab === 'music' && (
                <div role="tabpanel" id="panel-music" aria-labelledby="tab-music" className="flex flex-col gap-md">
                  {sounds && sounds.songs.length === 0 && (
                    <p role="alert" className="text-[0.9375rem] font-semibold text-error">
                      Wrenn couldn't find its own songs. You can still add your own.
                    </p>
                  )}
                  <label className="flex flex-col gap-xs">
                <span className="text-[0.9375rem] font-semibold text-navy">Wrenn's music</span>
                <select className={selectClass} value={song} onChange={(e) => setSong(e.target.value)} disabled={!sounds?.songs.length}>
                  {vibes.map((v) => (
                    <optgroup key={v.id} label={v.name}>
                      {sounds?.songs
                        .filter((s) => s.vibe === v.id)
                        .map((s) => (
                          <option key={s.file} value={s.file}>
                            {s.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-sm">
                <button type="button" className={TOOL} onClick={addSong} disabled={!song || busy}>
                  Add song
                </button>
                <FileButton label="Your own song" accept={songTypes} onFile={(f) => addOwnFile('sound', f)} disabled={busy} />
              </div>
              <label className="mt-sm flex flex-col gap-xs">
                <span className="text-[0.9375rem] font-semibold text-navy">Sound effect</span>
                <select className={selectClass} value={effect} onChange={(e) => setEffect(e.target.value)} disabled={!sounds?.effects.length}>
                  {sounds?.effects.map((s) => (
                    <option key={s.file} value={s.file}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button type="button" className={TOOL} onClick={addEffect} disabled={!effect || busy}>
                  Add at playhead
                </button>
              </div>
                </div>
              )}
              {/* Subtitles: written down and burned in when the video is saved (main/subtitles/) */}
              {tab === 'subtitles' && (
                <div role="tabpanel" id="panel-subtitles" aria-labelledby="tab-subtitles" data-slot="subtitles">
                  <SubtitleOptions value={draft.subtitles} onChange={(subtitles) => onChange({ subtitles })} still={stills.get('none')} />
                </div>
              )}
              {tab === 'text' && (
                <div role="tabpanel" id="panel-text" aria-labelledby="tab-text">
                  <TextPanel
                    count={(timeline.text ?? []).length}
                    onAdd={addText}
                    disabled={busy}
                  />
                </div>
              )}

              {tab === 'more' && (
                <div role="tabpanel" id="panel-more" aria-labelledby="tab-more" className="flex flex-col gap-lg">
                  <SubSection title="Volume">
                <Volume label="Video sound" value={timeline.volume.video} onChange={(video) => vol({ video })} />
                <Volume label="Voice" value={timeline.volume.voice} onChange={(voice) => vol({ voice })} />
                <Volume label="Music & sound" value={timeline.volume.sound} onChange={(sound) => vol({ sound })} />
                <Toggle
                  label="Music dips under voice"
                  hint="Music and effects go quieter while someone talks."
                  checked={timeline.duck}
                  onChange={(duck) => setTimeline({ ...timeline, duck })}
                />
              </SubSection>

              <SubSection title="Clean sound">
                <Toggle
                  label="Clean up the sound"
                  hint="Less hum and hiss, and the same loudness all the way."
                  checked={draft.cleanAudio}
                  onChange={(cleanAudio) => onChange({ cleanAudio })}
                />
              </SubSection>

              <SubSection title="Wrenn watermark">
                <Toggle
                  label="Show the Wrenn watermark"
                  hint="A small watermark on the last second of your video. Same switch as in Settings."
                  checked={watermark}
                  onChange={(on) => {
                    setProblem('')
                    void onChangeWatermark(on).catch(() => setProblem("Wrenn couldn't save that. Try again."))
                  }}
                />
              </SubSection>

              <SubSection title="Color">
                <ChoiceGroup
                  legend="Color look"
                  hideLegend
                  name="edit-look"
                  columns="grid-cols-2"
                  value={draft.look}
                  onChange={(look) => onChange({ look })}
                  options={editLooks.map((look) => {
                    const still = stills.get(look.id)
                    return {
                      ...look,
                      visual: still ? (
                        <img src={still} alt="" className="aspect-video w-full rounded-sm object-cover" />
                      ) : (
                        <span aria-hidden className="block aspect-video w-full rounded-sm bg-line" />
                      )
                    }
                  })}
                />
              </SubSection>

              <SubSection title="Size">
                <CompactChoice legend="Video size" name="edit-size" value={draft.size} onChange={(size) => onChange({ size })} options={sizeOptions} />
              </SubSection>
                </div>
              )}
          </div>
        </aside>
        )}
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
            if (el) audioEls.current.set(clip.id, el)
            else audioEls.current.delete(clip.id)
          }}
        />
      ))}
    </div>
  )
}

