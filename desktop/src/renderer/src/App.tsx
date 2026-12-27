import { useCallback, useEffect, useRef, useState } from 'react'
import { MarkerFilters } from './components/BlobWord'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Header } from './components/Header'
import { Sidebar, TopBar, useSidebarSmall, type NavId } from './components/Sidebar'
import { UpdateBanner } from './components/UpdateBanner'
import {
  applyDemo,
  applyGrab,
  cleanError,
  type GrabbedFile,
  type CustomTemplate,
  draftFiles,
  draftMusic,
  draftTalk,
  draftVoice,
  emptyEditDraft,
  editRequest,
  newTimeline,
  draftFileUrl,
  restoreEditDraft,
  savedEditDraft,
  emptyTemplateDraft,
  folderOf,
  hasEdits,
  type EditDraft,
  type EditEvent,
  type JobEvent,
  type JobRequest,
  type Settings as SettingsData,
  type ReleaseInfo,
  type SiteGrab,
  type TemplateDraft,
  type VideoInfo
} from './data'
import { changesEdit, useEditHistory } from './editHistory'
import { CustomTemplateForm, emptyCustomForm } from './screens/CustomTemplateForm'
import { Done } from './screens/Done'
import { EditGenerating } from './screens/EditGenerating'
import { EditUpload } from './screens/EditUpload'
import { Editor } from './screens/Editor'
import { Generating } from './screens/Generating'
import { Home } from './screens/Home'
import { Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { TemplateOptions } from './screens/TemplateOptions'
import { TemplatePick } from './screens/TemplatePick'
import { TemplateUpload } from './screens/TemplateUpload'
import { Videos } from './screens/Videos'
import { rulesFor } from '../../shared/templates'

// Every screen in the app. A plain state value picks which one shows (no router package).
type Screen =
  | 'setup'
  | 'home'
  | 'template-pick'
  | 'template-options'
  | 'template-upload'
  | 'template-custom'
  | 'edit-upload'
  | 'edit-editor'
  | 'generating'
  | 'edit-generating'
  | 'done'
  | 'videos'
  | 'settings'

// Which sidebar item is lit up on each screen
function navFor(screen: Screen): NavId {
  if (screen === 'settings') return 'settings'
  if (screen.startsWith('template-')) return 'templates'
  if (screen === 'videos' || screen === 'done') return 'videos'
  return 'home'
}

// Shown when no video exists yet, so we can't read the real folder from a video's path
const DEFAULT_FOLDER = 'Videos\\Wrenn'

function App() {
  // Null until the settings file is read, so the wrong first screen never flashes
  const [settings, setSettings] = useState<SettingsData | null>(null)
  const [screen, setScreen] = useState<Screen>('setup')
  // Sidebar full or small (the top bar's menu button switches it)
  const [sidebarSmall, toggleSidebar] = useSidebarSmall()

  const [templateDraft, setTemplateDraft] = useState<TemplateDraft>(emptyTemplateDraft)
  const [editDraft, setEditDraft] = useState<EditDraft>(emptyEditDraft)
  // "Your videos" on Home, newest first, from the Videos\Wrenn folder
  const [videos, setVideos] = useState<VideoInfo[]>([])
  // "My own prompt" templates saved on this computer
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([])
  // What's typed in the "My own prompt" form. Kept here, so leaving the page doesn't lose a long prompt.
  const [customForm, setCustomForm] = useState(emptyCustomForm)
  // The video the Done screen shows, and whether it was just made
  // note: a short message about the sound, if it didn't go as picked
  // before: the original video, right after an edit (Done can switch to it)
  const [openVideo, setOpenVideo] = useState<{ video: VideoInfo; isNew: boolean; note?: string; before?: string } | null>(null)

  // The template job being made right now
  const [jobEvent, setJobEvent] = useState<JobEvent | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')
  // Refs, so the event listener always sees the current job without re-subscribing
  const jobIdRef = useRef<string | null>(null)
  const startingRef = useRef(false)
  // Events that arrive before startJob answers with the job id
  const earlyEvents = useRef(new Map<string, JobEvent>())
  // True right after the user stops a video: the upload screen says "Stopped" once.
  // Cleared as soon as they go anywhere else (adjusted while rendering, like Generating does).
  const [stopped, setStopped] = useState(false)
  if (stopped && screen !== 'template-upload' && screen !== 'edit-editor') setStopped(false)

  // A newer Wrenn is downloaded and ready (installed app only). Null until then.
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  useEffect(() => window.api.onUpdateReady(setUpdateVersion), [])

  // True while "Make my video" grabs screenshots from the user's site first
  const [autoGrabbing, setAutoGrabbing] = useState(false)
  // The newest draft and screen, for code that waits a long time (the grab) and must not
  // use an old copy
  const latest = useRef({ draft: templateDraft, screen, openVideo })
  latest.current = { draft: templateDraft, screen, openVideo }

  const updateTemplate = (changes: Partial<TemplateDraft>) => setTemplateDraft((d) => ({ ...d, ...changes }))
  // "Grab from my site" finished. Uses the newest draft, since the grab takes a while.
  const applySiteGrab = (grab: SiteGrab) => setTemplateDraft((d) => applyGrab(d, grab))
  // "Record a demo" finished (it takes a minute): same, the newest draft
  const applySiteDemo = (demo: GrabbedFile) => setTemplateDraft((d) => applyDemo(d, demo))
  // "Read release" finished: same. No brand name yet: the repo's name is a good start.
  const applyRelease = (release: ReleaseInfo) =>
    setTemplateDraft((d) => ({ ...d, release, brandName: d.brandName.trim() ? d.brandName : (release.repo.split('/')[1] ?? '') }))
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

  // Read the settings file once, then pick the first screen
  useEffect(() => {
    let alive = true
    window.api
      .getSettings()
      .catch(
        (): SettingsData => ({
          setupDone: false,
          voiceoverKey: '',
          ai: 'claude',
          model: 'sonnet',
          lookCheck: true,
          watermark: true,
          freeProvider: 'openrouter',
          openrouterKey: '',
          geminiKey: ''
        })
      )
      .then((loaded) => {
        if (!alive) return
        setSettings(loaded)
        setScreen(loaded.setupDone ? 'home' : 'setup')
      })
    return () => {
      alive = false
    }
  }, [])

  const refreshVideos = useCallback(async () => {
    try {
      setVideos(await window.api.listVideos())
    } catch {
      // Keep the old list if the folder can't be read
    }
  }, [])

  // Read the folder again each time the list shows, and when the user comes back to Wrenn:
  // they may have deleted or moved a video in the folder
  const showsVideos = screen === 'home' || screen === 'videos'
  useEffect(() => {
    refreshVideos()
    if (!showsVideos) return
    window.addEventListener('focus', refreshVideos)
    return () => window.removeEventListener('focus', refreshVideos)
  }, [showsVideos, refreshVideos])

  // The user's own saved prompt templates, read once when the app opens
  useEffect(() => {
    let alive = true
    window.api
      .listCustomTemplates()
      .then((list) => {
        if (alive) setCustomTemplates(list)
      })
      .catch(() => {
        // Can't read the file: show none
      })
    return () => {
      alive = false
    }
  }, [])

  async function deleteCustomTemplate(id: string) {
    await window.api.deleteCustomTemplate(id)
    setCustomTemplates((list) => list.filter((t) => t.id !== id))
    // If it was the picked one, go back to the default so a later job can't ask for it
    if (templateDraft.templateId === id) updateTemplate({ templateId: emptyTemplateDraft.templateId })
  }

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
        setJobEvent({ ...event, stage: 'failed', message: "Your video was made, but Wrenn couldn't find it. Look in your Videos\\Wrenn folder." })
      } else if (event.stage === 'cancelled') {
        jobIdRef.current = null
        setStopped(true)
        setScreen('template-upload')
      } else {
        setJobEvent(event)
      }
    },
    [refreshVideos]
  )

  // Listen for job progress for as long as the app is open. Events for other jobs are ignored.
  useEffect(() => {
    return window.api.onJobEvent((event) => {
      if (event.jobId === jobIdRef.current) applyJobEvent(event)
      else if (startingRef.current) earlyEvents.current.set(event.jobId, event)
    })
  }, [applyJobEvent])

  // "Make my video" on the template path. Runs from the click, not an effect,
  // so React's double run in development can't start two jobs.
  async function startTemplateJob() {
    setStartError('')
    setStarting(true)
    startingRef.current = true
    earlyEvents.current.clear()
    try {
      // A link but no screenshots yet (they never clicked Grab): grab from the site first,
      // so the link alone is enough
      let draft = templateDraft
      const siteUrl = draft.siteUrl.trim()
      const noScreens = draft.photos.length === 0 && draft.recordings.length === 0
      if (rulesFor(draft.templateId).needs === 'screens' && noScreens && siteUrl) {
        setAutoGrabbing(true)
        const grab = await window.api.grabSite(siteUrl)
        // The grab takes a while: use what the user typed in the meantime, not the old copy
        draft = applyGrab(latest.current.draft, grab)
        setTemplateDraft((d) => applyGrab(d, grab))
        // They left the upload step while it grabbed: don't start a video behind their back
        if (latest.current.screen !== 'template-upload') return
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
        ...(draft.release ? { release: draft.release } : {})
      }
      const { jobId } = await window.api.startJob(request)
      jobIdRef.current = jobId
      // lookCheck: so the "Checking how it looks" step shows from the start (the main process sends it too)
      setJobEvent({ jobId, stage: 'waiting-for-claude', lookCheck: settings?.lookCheck, aiVoice: draft.voice === 'ai' })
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
    setScreen('template-upload')
  }

  function cancelJob() {
    const id = jobIdRef.current
    if (id) window.api.cancelJob(id).catch(() => {})
    leaveJob()
    setStopped(true)
  }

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
    [refreshVideos]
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

  async function saveSettings(changes: Partial<SettingsData>) {
    setSettings(await window.api.saveSettings(changes))
  }

  function openSettings() {
    setScreen('settings')
  }

  // A sidebar click. Drafts stay as they are, so going back to Templates keeps the answers.
  function goTo(id: NavId) {
    if (id === 'templates') setScreen('template-pick')
    else setScreen(id)
  }

  // "Edit this video" on a template video: it becomes the new edit. Another unfinished edit is
  // replaced (Done asks first). Already editing this one: go back to it.
  // It plays from its Your videos address. The original file is never changed: saving makes a new video.
  async function editVideo(video: VideoInfo) {
    if (editDraft.videoPath === video.filePath && editDraft.timeline) {
      setEditError('')
      setScreen('edit-editor')
      return
    }
    const probe = await window.api.probeEdit(video.filePath)
    // Reading takes a second or two. They went somewhere else: don't pull them back.
    const now = latest.current
    if (now.screen !== 'done' || now.openVideo?.video.id !== video.id) return
    resetEditHistory()
    setEditDraft({
      ...emptyEditDraft,
      video: [new File([], video.fileName)],
      videoPath: video.filePath,
      videoUrl: video.url,
      probe,
      timeline: newTimeline(probe.duration)
    })
    setEditError('')
    setScreen('edit-editor')
  }

  // "Make another": a clean start for the path this video came from. The other path keeps its work.
  function startOver() {
    if (openVideo?.video.kind === 'edit') {
      setEditDraft(emptyEditDraft)
      resetEditHistory()
      setEditError('')
    } else {
      setTemplateDraft(emptyTemplateDraft)
      setStartError('')
    }
    setScreen('home')
  }

  // Move keyboard focus to the new screen, so keyboard and screen reader users know it changed
  const mainRef = useRef<HTMLElement>(null)
  // Each new screen also starts at the top, with the logo in view. preventScroll stops
  // the focus from scrolling the logo out of sight.
  useEffect(() => {
    window.scrollTo(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }, [screen])

  // Tiny blank moment while the settings file loads
  if (!settings) return <div className="min-h-screen" aria-busy="true" />

  // No sidebar during setup or while a video is being made, so nobody can wander off
  // mid-video. Those screens get a plain logo bar instead.
  const busy = screen === 'setup' || screen === 'generating' || screen === 'edit-generating'
  const centered = busy || screen === 'done'
  const outputFolder = videos[0] ? folderOf(videos[0].filePath) : DEFAULT_FOLDER

  return (
    <div className="flex min-h-screen flex-col">
      <MarkerFilters />
      {!busy && <TopBar small={sidebarSmall} onToggle={toggleSidebar} />}
      <div className="flex flex-1">
      {/* Locked for the moment a video is starting, so a click can't race it */}
      {!busy && <Sidebar active={navFor(screen)} onGo={goTo} disabled={starting || editStarting} small={sidebarSmall} />}
      <div className="flex min-w-0 flex-1 flex-col">
        {busy && <Header />}
        {/* Hidden while a video is being made, so a restart can't cut a job short.
            If they never click Restart, the update installs when Wrenn closes. */}
        {updateVersion && !updateDismissed && !busy && !starting && (
          <div className="pt-lg">
            <UpdateBanner onDismiss={() => setUpdateDismissed(true)} />
          </div>
        )}
        {/* The key makes each new screen play its small entrance */}
        <main
          key={screen}
          ref={mainRef}
          tabIndex={-1}
          // Short "moment" screens sit in the middle. Step and form screens start at the top,
          // so the title and Back link stay in the same spot from step to step.
          className={`screen-in flex flex-1 flex-col px-xl outline-none ${screen === 'edit-editor' ? 'pb-md' : 'pb-2xl'} ${centered ? 'justify-center pt-md' : 'pt-md'}`}
        >
          <ErrorBoundary>
          {screen === 'setup' && (
            <Setup
              ai={settings.ai}
              onPickAi={async (ai) => {
                const saved = await window.api.saveSettings({ ai })
                // Keep the ElevenLabs key typed on this screen: it only saves on Continue
                setSettings((current) => ({ ...saved, voiceoverKey: current?.voiceoverKey ?? saved.voiceoverKey }))
              }}
              voiceoverKey={settings.voiceoverKey}
              onKeyChange={(voiceoverKey) => setSettings({ ...settings, voiceoverKey })}
              freeProvider={settings.freeProvider}
              openrouterKey={settings.openrouterKey}
              geminiKey={settings.geminiKey}
              onSaveFree={async (changes) => {
                const saved = await window.api.saveSettings(changes)
                // Keep the ElevenLabs key typed on this screen: it only saves on Continue
                setSettings((current) => ({ ...saved, voiceoverKey: current?.voiceoverKey ?? saved.voiceoverKey }))
              }}
              onContinue={async () => {
                await saveSettings({ setupDone: true, voiceoverKey: settings.voiceoverKey })
                setScreen('home')
              }}
            />
          )}
  
          {screen === 'home' && (
            <Home
              videos={videos}
              onOpenVideo={(video) => {
                setOpenVideo({ video, isNew: false })
                setScreen('done')
              }}
              onTemplate={() => setScreen('template-pick')}
              onEdit={() => setScreen('edit-upload')}
              onSeeAllVideos={() => setScreen('videos')}
            />
          )}
  
          {screen === 'videos' && (
            <Videos
              videos={videos}
              onMakeVideo={() => setScreen('template-pick')}
              onOpenVideo={(video) => {
                setOpenVideo({ video, isNew: false })
                setScreen('done')
              }}
            />
          )}
  
          {screen === 'template-pick' && (
            <TemplatePick
              onPick={(templateId) => {
                // Keep the picked length if this template offers it, else its first one
                const offered = rulesFor(templateId).lengths
                updateTemplate({
                  templateId,
                  length: offered.includes(templateDraft.length) ? templateDraft.length : offered[0]
                })
                setScreen('template-options')
              }}
              customTemplates={customTemplates}
              onNewCustom={() => setScreen('template-custom')}
              onDeleteCustom={deleteCustomTemplate}
            />
          )}

          {screen === 'template-custom' && (
            <CustomTemplateForm
              value={customForm}
              onChange={setCustomForm}
              onBack={() => setScreen('template-pick')}
              onSave={async (template) => {
                const saved = await window.api.saveCustomTemplate(template)
                setCustomTemplates((list) => [...list, saved])
                setCustomForm(emptyCustomForm)
                setScreen('template-pick')
              }}
            />
          )}
  
          {screen === 'template-options' && (
            <TemplateOptions
              draft={templateDraft}
              onChange={updateTemplate}
              hasElevenLabsKey={settings.voiceoverKey.trim() !== ''}
              onOpenSettings={openSettings}
              onBack={() => setScreen('template-pick')}
              onNext={() => setScreen('template-upload')}
            />
          )}
  
          {screen === 'template-upload' && (
            <TemplateUpload
              draft={templateDraft}
              onChange={updateTemplate}
              onSiteGrabbed={applySiteGrab}
              onDemoRecorded={applySiteDemo}
              onReleaseRead={applyRelease}
              // Not while a video is starting (the site grab can take 20 seconds)
              onBack={() => {
                if (!startingRef.current) setScreen('template-options')
              }}
              onGenerate={startTemplateJob}
              starting={starting}
              grabbing={autoGrabbing}
              error={startError}
              stopped={stopped}
            />
          )}
  
          {screen === 'edit-upload' && (
            <EditUpload
              draft={editDraft}
              onChange={updateEdit}
              onBack={() => setScreen('home')}
              onNext={() => {
                setEditError('')
                setScreen('edit-editor')
              }}
            />
          )}

          {screen === 'edit-editor' && editDraft.timeline && editDraft.probe && (
            <Editor
              draft={editDraft}
              onChange={updateEdit}
              onBack={() => {
                if (!editStarting) setScreen('edit-upload')
              }}
              onExport={startEditJob}
              hasElevenLabsKey={settings.voiceoverKey.trim() !== ''}
              onOpenSettings={openSettings}
              watermark={settings.watermark}
              onChangeWatermark={(watermark) => saveSettings({ watermark })}
              onUndo={editHistory.undo}
              onRedo={editHistory.redo}
              onNewStep={editHistory.step}
              canUndo={editHistory.canUndo}
              canRedo={editHistory.canRedo}
              starting={editStarting}
              error={editError || (editSaveFailed ? "Wrenn couldn't keep your last changes. Check that your drive isn't full, and don't close Wrenn yet." : '')}
              stopped={stopped}
            />
          )}
  
          {screen === 'generating' && jobEvent && (
            <Generating
              event={jobEvent}
              onCancel={cancelJob}
              onTryAgain={leaveJob}
            />
          )}
  
          {screen === 'edit-generating' && editEvent && (
            <EditGenerating
              event={editEvent}
              steps={editSteps}
              onCancel={cancelEditJob}
              onTryAgain={() => setScreen('edit-editor')}
            />
          )}
  
          {screen === 'done' && openVideo && (
            <Done
              // A new video starts fresh (launch pack, phone view, before and after)
              key={openVideo.video.id}
              video={openVideo.video}
              isNew={openVideo.isNew}
              note={openVideo.note}
              before={openVideo.before}
              onAnother={startOver}
              onHome={() => setScreen('videos')}
              onEdit={() => editVideo(openVideo.video)}
              // Their own edit of another video, which "Edit this video" would replace
              unfinishedEdit={
                unfinishedEdit && editDraft.videoPath !== openVideo.video.filePath ? (editDraft.video[0]?.name ?? 'another video') : undefined
              }
            />
          )}
  
          {screen === 'settings' && (
            <Settings
              ai={settings.ai}
              model={settings.model}
              onChangeAi={(ai) => saveSettings({ ai })}
              onChangeModel={(model) => saveSettings({ model })}
              lookCheck={settings.lookCheck}
              onChangeLookCheck={(lookCheck) => saveSettings({ lookCheck })}
              watermark={settings.watermark}
              onChangeWatermark={(watermark) => saveSettings({ watermark })}
              voiceoverKey={settings.voiceoverKey}
              onSaveKey={(voiceoverKey) => saveSettings({ voiceoverKey })}
              freeProvider={settings.freeProvider}
              openrouterKey={settings.openrouterKey}
              geminiKey={settings.geminiKey}
              onSaveFree={saveSettings}
              outputFolder={outputFolder}
            />
          )}
          </ErrorBoundary>
        </main>
      </div>
      </div>
    </div>
  )
}

export default App
