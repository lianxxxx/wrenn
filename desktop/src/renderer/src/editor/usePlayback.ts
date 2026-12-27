import { useCallback, useEffect, useRef, useState } from 'react'
import { audioEnd, locate, playbackStep, timelineLength, toTimeline } from '../../../shared/timeline'
import type { EditDraft, EditorTimeline } from '../data'

export type Playback = ReturnType<typeof usePlayback>

// The editor's preview: one <video> that plays the original file and jumps over the cut parts,
// with a hidden <audio> for each sound on the timeline. "time" is the playhead, in seconds of the
// edited video.
export function usePlayback(draft: EditDraft, timeline: EditorTimeline) {
  const total = timelineLength(timeline.video)
  // Opens where the user left it
  const [time, setTime] = useState(() => Math.min(draft.view.time, total))
  const [playing, setPlaying] = useState(false)
  // True when this computer can't play the video (saving still works: ffmpeg reads more kinds)
  const [noPreview, setNoPreview] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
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

  // Back to the start without moving the video yet: for new pieces, which move it when they're in
  const rewind = useCallback(() => {
    latest.current.time = 0
    setTime(0)
  }, [])

  const onLoaded = (): void => {
    setNoPreview(false)
    // Show the frame at the saved playhead once the video can seek
    seek(latest.current.time)
  }

  return {
    total,
    time,
    playing,
    noPreview,
    videoUrl,
    videoRef,
    audioEls,
    latest,
    seek,
    play,
    pause,
    togglePlay,
    rewind,
    onLoaded,
    onError: () => setNoPreview(true)
  }
}
