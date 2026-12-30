import { useEffect, useRef, useState } from 'react'
import { navFor, type OpenVideo, type Screen } from './app/screens'
import { useCustomTemplates } from './app/useCustomTemplates'
import { useEditDraft } from './app/useEditDraft'
import { useEditJob } from './app/useEditJob'
import { useSiteLook } from './app/useSiteLook'
import { useSettings } from './app/useSettings'
import { useTemplateJob } from './app/useTemplateJob'
import { useVideos } from './app/useVideos'
import { MarkerFilters } from './components/BlobWord'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Header } from './components/Header'
import { Sidebar, TopBar, useSidebarSmall, type NavId } from './components/Sidebar'
import { UpdateBanner } from './components/UpdateBanner'
import {
  applyDemo,
  applyGrab,
  emptyEditDraft,
  emptyTemplateDraft,
  folderOf,
  newTimeline,
  type GrabbedFile,
  type ReleaseInfo,
  type SiteGrab,
  type TemplateDraft,
  type VideoInfo
} from './data'
import { CustomTemplateForm, emptyCustomForm } from './screens/CustomTemplateForm'
import { Done } from './screens/Done'
import { EditGenerating } from './screens/EditGenerating'
import { EditUpload } from './screens/EditUpload'
import { Editor } from './screens/Editor'
import { Generating } from './screens/Generating'
import { Home } from './screens/Home'
import { PickIdea } from './screens/PickIdea'
import { QuickStart } from './screens/QuickStart'
import { Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { TemplateOptions } from './screens/TemplateOptions'
import { TemplatePick } from './screens/TemplatePick'
import { TemplateUpload } from './screens/TemplateUpload'
import { Videos } from './screens/Videos'
import { AI_COPY, FREE_PROVIDER_COPY } from './aiCopy'
import { fitLength } from '../../shared/suggest'

// Shown when no video exists yet, so we can't read the real folder from a video's path
const DEFAULT_FOLDER = 'Videos\\Wrenn'

// Picks the screen and hands each one what it needs. The work behind the screens is in app/:
// the edit's draft, the settings, the list of videos, and the two jobs (template and edit).
//
// Keep the order of the hooks below: their effects run in this order.
function App() {
  const [screen, setScreen] = useState<Screen>('setup')
  // Sidebar full or small (the top bar's menu button switches it)
  const [sidebarSmall, toggleSidebar] = useSidebarSmall()

  const [templateDraft, setTemplateDraft] = useState<TemplateDraft>(emptyTemplateDraft)
  // "Make it for me" has its own answers, so its guesses never change what was picked in Templates
  const [quickDraft, setQuickDraft] = useState<TemplateDraft>(emptyTemplateDraft)
  const siteLook = useSiteLook(setQuickDraft)
  // Which of the two the last video came from, for "Make another"
  const madeWithQuick = useRef(false)
  const [openVideo, setOpenVideo] = useState<OpenVideo | null>(null)

  // True right after the user stops a video: the upload screen says "Stopped" once.
  // Cleared as soon as they go anywhere else (adjusted while rendering, like Generating does).
  const [stopped, setStopped] = useState(false)
  if (stopped && screen !== 'template-upload' && screen !== 'quick-start' && screen !== 'edit-editor') setStopped(false)

  // A newer Wrenn is downloaded and ready (installed app only). Null until then.
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  useEffect(() => window.api.onUpdateReady(setUpdateVersion), [])

  // The newest draft and screen, for code that waits a long time (the grab) and must not
  // use an old copy
  const onQuickStart = screen === 'quick-start'
  const jobDraft = onQuickStart ? quickDraft : templateDraft
  const latest = useRef({ draft: jobDraft, screen, openVideo })
  latest.current = { draft: jobDraft, screen, openVideo }

  const updateTemplate = (changes: Partial<TemplateDraft>) => setTemplateDraft((d) => ({ ...d, ...changes }))
  // "Grab from my site" finished. Uses the newest draft, since the grab takes a while.
  const applySiteGrab = (grab: SiteGrab) => setTemplateDraft((d) => applyGrab(d, grab))
  // "Record a demo" finished (it takes a minute): same, the newest draft
  const applySiteDemo = (demo: GrabbedFile) => setTemplateDraft((d) => applyDemo(d, demo))
  // "Read release" finished: same. No brand name yet: the repo's name is a good start.
  const applyRelease = (release: ReleaseInfo) =>
    setTemplateDraft((d) => ({ ...d, release, brandName: d.brandName.trim() ? d.brandName : (release.repo.split('/')[1] ?? '') }))

  const { editDraft, setEditDraft, updateEdit, editHistory, resetEditHistory, editSaveFailed } = useEditDraft()
  const { settings, setSettings, saveSettings } = useSettings((loaded) => setScreen(loaded.setupDone ? 'home' : 'setup'))
  const { videos, refreshVideos } = useVideos(screen === 'home' || screen === 'videos')
  const { customTemplates, setCustomTemplates, customForm, setCustomForm } = useCustomTemplates()
  const { jobEvent, pictures, starting, startingRef, startError, setStartError, autoGrabbing, startTemplateJob, leaveJob, cancelJob, pickIdea, startFix } = useTemplateJob({
    templateDraft: jobDraft,
    setTemplateDraft: onQuickStart ? setQuickDraft : setTemplateDraft,
    latest,
    lookCheck: settings?.lookCheck,
    setScreen,
    setOpenVideo,
    setStopped,
    refreshVideos
  })
  const { editEvent, editSteps, editStarting, editError, setEditError, unfinishedEdit, startEditJob, cancelEditJob } = useEditJob({
    editDraft,
    setScreen,
    setOpenVideo,
    setStopped,
    refreshVideos
  })

  async function deleteCustomTemplate(id: string) {
    await window.api.deleteCustomTemplate(id)
    setCustomTemplates((list) => list.filter((t) => t.id !== id))
    // If it was the picked one, go back to the default so a later job can't ask for it
    if (templateDraft.templateId === id) updateTemplate({ templateId: emptyTemplateDraft.templateId })
  }

  // Picks a template on the template path. Keeps the picked length if this template offers it.
  function pickTemplate(templateId: string) {
    updateTemplate({ templateId, length: fitLength(templateId, templateDraft.length) })
    // An error of "Make it for me" doesn't belong here
    setStartError('')
    setScreen('template-options')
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
      // Only the answers this video was made with
      if (madeWithQuick.current) {
        setQuickDraft(emptyTemplateDraft)
        siteLook.clearError()
      } else setTemplateDraft(emptyTemplateDraft)
      setStartError('')
    }
    setScreen('home')
  }

  // "Three ideas first": waiting for the ideas, or picking one
  const ideasStage = jobEvent?.stage === 'making-ideas' || jobEvent?.stage === 'pick-idea' ? jobEvent.stage : ''

  // Move keyboard focus to the new screen, so keyboard and screen reader users know it changed
  const mainRef = useRef<HTMLElement>(null)
  // Each new screen also starts at the top, with the logo in view. preventScroll stops
  // the focus from scrolling the logo out of sight.
  useEffect(() => {
    window.scrollTo(0, 0)
    mainRef.current?.focus({ preventScroll: true })
  }, [screen, ideasStage])

  // Tiny blank moment while the settings file loads
  if (!settings) return <div className="min-h-screen" aria-busy="true" />

  // No sidebar during setup or while a video is being made, so nobody can wander off
  // mid-video. Those screens get a plain logo bar instead.
  const busy = screen === 'setup' || screen === 'generating' || screen === 'edit-generating'
  const centered = busy || screen === 'done'
  const aiName = settings.ai === 'free' ? FREE_PROVIDER_COPY[settings.freeProvider].name : AI_COPY[settings.ai].name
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
              onQuick={() => {
                setStartError('')
                setScreen('quick-start')
              }}
              onPickTemplate={pickTemplate}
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
  
          {screen === 'quick-start' && (
            <QuickStart
              draft={quickDraft}
              aiName={aiName}
              onChange={setQuickDraft}
              siteLook={siteLook}
              onBack={() => {
                if (!startingRef.current) setScreen('home')
              }}
              onMoreOptions={() => {
                // Only what this screen asks for: their music, voice and words in Templates stay
                const { templateId, size, length, vibe, photos, recordings, logo, fonts, brandName, siteUrl, site, project } = quickDraft
                updateTemplate({ templateId, size, length, vibe, photos, recordings, logo, fonts, brandName, siteUrl, site, project })
                setStartError('')
                setScreen('template-options')
              }}
              onGenerate={() => {
                madeWithQuick.current = true
                void startTemplateJob()
              }}
              starting={starting}
              error={startError}
              stopped={stopped}
            />
          )}

          {screen === 'template-pick' && (
            <TemplatePick
              onPick={pickTemplate}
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
              aiName={aiName}
              onChange={updateTemplate}
              onSiteGrabbed={applySiteGrab}
              onDemoRecorded={applySiteDemo}
              onReleaseRead={applyRelease}
              // Not while a video is starting (the site grab can take 20 seconds)
              onBack={() => {
                if (!startingRef.current) setScreen('template-options')
              }}
              onGenerate={() => {
                madeWithQuick.current = false
                void startTemplateJob()
              }}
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
  
          {screen === 'generating' && jobEvent && ideasStage && (
            <PickIdea key={jobEvent.stage} event={jobEvent} onChoose={pickIdea} onCancel={cancelJob} />
          )}

          {screen === 'generating' && jobEvent && !ideasStage && (
            <Generating
              event={jobEvent}
              pictures={pictures}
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
              onFix={startFix}
              versions={openVideo.video.job ? videos.filter((v) => v.job?.id === openVideo.video.job?.id).sort((a, b) => a.job!.version - b.job!.version) : []}
              onOpenVersion={(video) => {
                setOpenVideo({ video, isNew: false })
                // The screen starts fresh, so put the keyboard back on the version they picked
                requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[name="versions"]:checked')?.focus())
              }}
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
              ideasFirst={settings.ideasFirst}
              onChangeIdeasFirst={(ideasFirst) => saveSettings({ ideasFirst })}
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
