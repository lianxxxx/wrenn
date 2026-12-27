import { useEffect, useRef, useState, type RefObject } from 'react'
import { MAX_AUDIO_CLIPS } from '../../../shared/timeline'
import { DEFAULT_AI_VOICE } from '../../../shared/voices'
import { aiVoiceChoices, cleanError, newId, type EditorClip, type EditorTimeline, type EditSounds } from '../data'
import { clock, micError, readLength, startRecording, type Recorder } from '../editorMedia'
import type { Selection } from '../components/TimelineTracks'
import type { Playback } from './usePlayback'

type Options = {
  timeline: EditorTimeline
  playback: Playback
  // False once the editor closed
  open: RefObject<boolean>
  // Changes the timeline as one Undo step
  setOwnStep: (next: EditorTimeline) => void
  setSelected: (selection: Selection) => void
  // The note on the preview, and the error line under it
  say: (message: string) => void
  fail: (message: string) => void
}

export type EditorSounds = ReturnType<typeof useEditorSounds>

// Everything that puts a sound on the timeline: files, Wrenn's songs and effects, a voiceover
// recorded with the microphone, and the AI voice.
export function useEditorSounds({ timeline, playback, open, setOwnStep, setSelected, say, fail }: Options) {
  const { total, latest, videoRef, play, pause } = playback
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
      fail(cleanError(e))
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
    setMakingVoice(true)
    say('Making the voice...')
    try {
      const { path, data } = await window.api.speakText(voiceText, aiVoice)
      if (!open.current) return
      const count = latest.current.timeline.voice.filter((c) => c.name.startsWith(`${name} `)).length + 1
      await placeFile('voice', 'voice', path, `${name} ${count}`, URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' })), at, false)
    } catch (e) {
      fail(cleanError(e))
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
        fail(cleanError(e))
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
      fail(micError(e))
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

  return {
    // Wrenn's own songs and effects (null while they load), and the picked ones
    library: sounds,
    song,
    setSong,
    effect,
    setEffect,
    addOwnFile,
    addSong,
    addEffect,
    // The microphone
    recording: !!recording,
    recordSeconds,
    toggleRecording,
    // The AI voice
    voiceText,
    setVoiceText,
    aiVoice,
    setAiVoice,
    makingVoice,
    makeVoice,
    // Something is on its way to the timeline: the other tools wait
    busy: !!recording || savingRecording || makingVoice,
    recordDisabled: savingRecording || makingVoice
  }
}
