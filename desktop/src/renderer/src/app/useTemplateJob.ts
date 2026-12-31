import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { rulesFor } from '../../../shared/templates'
import {
  applyGrab,
  cleanError,
  draftFiles,
  draftMusic,
  DEFAULT_FOLDER,
  draftTalk,
  draftVoice,
  type IdeaChoice,
  type JobEvent,
  type JobPicture,
  type JobRequest,
  type TemplateDraft
} from '../data'
import type { FixRequest } from '../../../shared/fixes'
import type { OpenVideo, Screen } from './screens'

type Options = {
  templateDraft: TemplateDraft
  setTemplateDraft: (change: (draft: TemplateDraft) => TemplateDraft) => void
  // The newest draft and screen, for the grab (it takes a while and must not use an old copy)
  latest: RefObject<{ draft: TemplateDraft; screen: Screen }>
  // The look check setting (undefined until the settings are read)
  lookCheck: boolean | undefined
  setScreen: (screen: Screen) => void
  setOpenVideo: (open: OpenVideo) => void
  setStopped: (stopped: boolean) => void
  // Must stay the same function between renders, or the job listener starts over each time
  refreshVideos: () => Promise<void>
}

// How many frames the waiting screen keeps
const MAX_PICTURES = 6

// The template job: "Make my video", its progress, and stopping it.
export function useTemplateJob({ templateDraft, setTemplateDraft, latest, lookCheck, setScreen, setOpenVideo, setStopped, refreshVideos }: Options) {
  // The template job being made right now
  const [jobEvent, setJobEvent] = useState<JobEvent | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  // Real frames of the video, newest last
  const [pictures, setPictures] = useState<JobPicture[]>([])
  // Refs, so the event listener always sees the current job without re-subscribing
  const jobIdRef = useRef<string | null>(null)
  const startingRef = useRef(false)
  // Events that arrive before startJob answers with the job id
  const earlyEvents = useRef(new Map<string, JobEvent>())
  // True while "Make my video" grabs screenshots from the user's site first
  const [autoGrabbing, setAutoGrabbing] = useState(false)
  // Where to go back to when a job stops: the upload step, or the video that was being changed
  const backTo = useRef<Screen>('template-upload')

  // React to one event for the current job
  const applyJobEvent = useCallback(
    (event: JobEvent) => {
      if (event.stage === 'done' && event.video) {
        jobIdRef.current = null
        setOpenVideo({ video: event.video, isNew: true, note: event.message })
        setScreen('done')
        refreshVideos()
      } else if (event.stage === 'done') {
        // Shouldn't happen: finished, but no video came with it
        setJobEvent({ ...event, stage: 'failed', message: `Your video was made, but Wrenn couldn't find it. Look in your ${DEFAULT_FOLDER} folder.` })
      } else if (event.stage === 'cancelled') {
        jobIdRef.current = null
        setStopped(true)
        setScreen(backTo.current)
      } else {
        setJobEvent(event)
      }
    },
    [refreshVideos, setOpenVideo, setScreen, setStopped]
  )

  // Listen for job progress for as long as the app is open. Events for other jobs are ignored.
  useEffect(() => {
    return window.api.onJobEvent((event) => {
      if (event.jobId === jobIdRef.current) applyJobEvent(event)
      else if (startingRef.current) earlyEvents.current.set(event.jobId, event)
    })
  }, [applyJobEvent])

  useEffect(
    () =>
      window.api.onJobPicture((picture) => {
        if (picture.jobId === jobIdRef.current) setPictures((all) => [...all, picture].slice(-MAX_PICTURES))
      }),
    []
  )

  // "Make my video" on the template path. Runs from the click, not an effect,
  // so React's double run in development can't start two jobs.
  async function startTemplateJob() {
    // The upload step, or "Make it for me"
    const from = latest.current.screen
    setStartError('')
    setStarting(true)
    startingRef.current = true
    earlyEvents.current.clear()
    try {
      // A link but no screenshots yet (they never clicked Grab): grab from the site first,
      // so the link alone is enough
      let draft = templateDraft
      const siteUrl = draft.siteUrl.trim()
      const noScreens = draft.photos.length === 0 && draft.recordings.length === 0 && !draft.project
      if (rulesFor(draft.templateId).needs === 'screens' && noScreens && siteUrl) {
        setAutoGrabbing(true)
        const grab = await window.api.grabSite(siteUrl)
        // The grab takes a while: use what the user typed in the meantime, not the old copy
        draft = applyGrab(latest.current.draft, grab)
        setTemplateDraft((d) => applyGrab(d, grab))
        // They left the upload step while it grabbed: don't start a video behind their back
        if (latest.current.screen !== from) return
      }
      const request: JobRequest = {
        templateId: draft.templateId,
        size: draft.size,
        length: draft.length,
        vibe: draft.vibe,
        brandName: draft.brandName.trim(),
        endingText: draft.cta.trim(),
        about: draft.about.trim(),
        extra: draft.extra.trim(),
        files: draftFiles(draft),
        ...draftMusic(draft),
        ...draftVoice(draft),
        ...draftTalk(draft),
        ...(draft.site ? { site: draft.site } : {}),
        ...(draft.release ? { release: draft.release } : {}),
        ...(draft.project ? { projectFolder: draft.project.folder } : {})
      }
      const { jobId } = await window.api.startJob(request)
      jobIdRef.current = jobId
      backTo.current = from
      setPictures([])
      // lookCheck: so the "Checking how it looks" step shows from the start (the main process sends it too)
      setJobEvent({ jobId, stage: 'waiting-for-claude', lookCheck: lookCheck, aiVoice: draft.voice === 'ai', size: draft.size })
      setScreen('generating')
      // Catch up on anything that came in while we waited for the id
      const early = earlyEvents.current.get(jobId)
      if (early) applyJobEvent(early)
    } catch (error) {
      setStartError(cleanError(error))
    } finally {
      setStarting(false)
      setAutoGrabbing(false)
      startingRef.current = false
      earlyEvents.current.clear()
    }
  }

  // Stop listening to this job and go back to the upload step. Answers and files stay.
  function leaveJob() {
    jobIdRef.current = null
    setScreen(backTo.current)
  }

  // "Fix this" on the Done screen. Rejects with a plain message when it can't start.
  async function startFix(fix: FixRequest) {
    startingRef.current = true
    earlyEvents.current.clear()
    try {
      const { jobId } = await window.api.startFix(fix)
      jobIdRef.current = jobId
      backTo.current = 'done'
      setPictures([])
      setJobEvent({ jobId, stage: 'waiting-for-claude', fixing: true })
      setScreen('generating')
      const early = earlyEvents.current.get(jobId)
      if (early) applyJobEvent(early)
    } finally {
      startingRef.current = false
      earlyEvents.current.clear()
    }
  }

  function pickIdea(choice: IdeaChoice) {
    const id = jobIdRef.current
    if (id) window.api.pickIdea(id, choice).catch(() => {})
  }

  function cancelJob() {
    const id = jobIdRef.current
    if (id) window.api.cancelJob(id).catch(() => {})
    leaveJob()
    setStopped(true)
  }

  return { jobEvent, pictures, starting, startingRef, startError, setStartError, autoGrabbing, startTemplateJob, leaveJob, cancelJob, pickIdea, startFix }
}
