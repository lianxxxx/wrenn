import { app, clipboard, dialog, shell, BrowserWindow, session, systemPreferences } from 'electron'
import { join } from 'path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { helperFor } from './ai'
import { fixMacPath, isMac, onlyRunFromPath } from './ai/shell'
import { checkKey as checkFreeKey, freeModels, requestsLeft } from './ai/free'
import { isAiId, isFreeProvider } from '../shared/models'
import { reloadAfterCrash, watchForErrors } from './crashes'
import { deleteCustomTemplate, listCustomTemplates, saveCustomTemplate } from './customTemplates'
import { anyJobRunning, cancelJob, fixInfo, pickIdea, cleanOldJobs, openClaudeInJob, startFix, startJob, stopAllJobs } from './jobs'
import { devServer, handle, PAGE_FILE } from './ipc'
import { clearEditDraft, editDraftSaved, loadEditDraft, saveEditDraft } from './editDraft'
import { launchPackFolder, outputDir, listVideos, videoPathFor } from './library'
import { makeLaunchPack } from './launchPack'
import { readRelease } from './githubRelease'
import { pickProject } from './pickProject'
import { recordSiteDemo } from './siteDemo'
import { getFfmpegPath } from './render/render'
import { registerMediaHandler, registerMediaScheme } from './media'
import { setPermissions } from './permissions'
import { getSettings, saveSettings } from './settings'
import { cleanOldGrabs, grabSite } from './siteGrab'
import { sleep } from './sleep'
import { probeWithLooks } from './edit/probe'
import { anyEditRunning, cancelEdit, checkFile, cleanPartFiles, pausesFor, startEdit, stopAllEdits, VIDEO_EXTS } from './edit/run'
import { listEditSounds, saveRecording, speakText } from './edit/sounds'
import { MODEL_MB, modelReady } from './subtitles/model'
import { startUpdateChecks } from './updates'

// Test-only: Playwright tests point settings at a temp folder, so they never touch real settings
if (process.env.WRENN_TEST_USER_DATA) app.setPath('userData', process.env.WRENN_TEST_USER_DATA)

// Errors nothing else caught go to a log on this computer (see crashes.ts)
watchForErrors()

// Only one Wrenn at a time for each settings folder: a second one would delete the first one's
// half-made videos when it opens, and both would write the same settings file. Opening Wrenn again
// shows the window that's already there. Not in npm run dev, so it can run next to the installed app.
const firstWrenn = devServer !== undefined || app.requestSingleInstanceLock()
if (!firstWrenn) app.quit()

// Mac: an app opened from Finder doesn't get the terminal's PATH, so add the usual tool folders
// (Claude Code, Codex, Homebrew, node). Does nothing on Windows.
fixMacPath()
// Windows: never run a "claude.cmd" that's lying in a video's folder
onlyRunFromPath()

// The wrenn-media:// address for playing videos has to be announced before the app is ready
registerMediaScheme()

// ---------------------------------------------------------------------------
// Actions the screens can ask for (see the bridge in preload/index.ts).
// Everything a screen sends is checked here or in the module it goes to.
// ---------------------------------------------------------------------------

// The AI calls take which AI ("claude", "codex" or "free", see ai/). The name comes from the page,
// so anything else is ignored: it checks as "not installed" and never installs or opens anything.
// Is that AI installed and signed in?
handle('check-ai', (_event, ai: unknown) =>
  isAiId(ai) ? helperFor(ai).check() : { installed: false, signedIn: false }
)
// Opens the AI's own sign-in, so the user signs in themselves
handle('open-ai-sign-in', async (_event, ai: unknown) => {
  if (isAiId(ai)) await helperFor(ai).openSignIn()
})
// Installs the AI with its maker's own installer, hidden. Only one install of each runs at a time.
handle('install-ai', (_event, ai: unknown) =>
  isAiId(ai) ? helperFor(ai).install() : { ok: false, message: "Wrenn doesn't know that AI." }
)

// The free AI (see ai/free.ts). The provider name comes from the page, so anything else is
// turned down. The key goes only to that provider and is never logged.
handle('check-free-key', (_event, provider: unknown, key: unknown) => {
  if (!isFreeProvider(provider) || typeof key !== 'string' || key.length > 500) return "Wrenn doesn't know that key."
  return checkFreeKey(provider, key)
})
// The free models to pick from. Gemini's list needs the saved key. [] when it can't be fetched.
handle('free-models', async (_event, provider: unknown) => {
  if (!isFreeProvider(provider)) return []
  const settings = await getSettings()
  try {
    return await freeModels(provider, provider === 'gemini' ? settings.geminiKey : settings.openrouterKey)
  } catch {
    return []
  }
})

// The free requests left today, for Settings
handle('free-requests-left', () => requestsLeft())

// Where finished videos go: Videos\Wrenn (outputDir makes it if it's missing), opened in File Explorer.
// The main process owns this path: the screens never send a path to open.
// Returns an error message, or an empty string if it worked.
handle('open-output-folder', () => shell.openPath(outputDir()))

// The Copy buttons on the Done screen (post captions). Plain text, not too long.
handle('copy-text', (_event, text: unknown) => {
  if (typeof text === 'string' && text.length <= 10_000) clipboard.writeText(text)
})

// Launch pack: a README loop and share pictures, in a folder next to the video (see launchPack.ts).
// The screens send the video's file name only; the main process finds the path.
// One at a time per video, so two quick clicks can't make the same folder at once.
const makingPacks = new Set<string>()
handle('make-launch-pack', async (_event, fileName: unknown) => {
  const video = await videoPathFor(fileName)
  if (makingPacks.has(video)) throw new Error('Wrenn is already making the launch pack for this video.')
  makingPacks.add(video)
  try {
    await makeLaunchPack(video, launchPackFolder(video), getFfmpegPath())
  } finally {
    makingPacks.delete(video)
  }
})
handle('open-launch-pack', async (_event, fileName: unknown) => shell.openPath(launchPackFolder(await videoPathFor(fileName))))

// Settings saved on this computer (see settings.ts)
handle('get-settings', () => getSettings())
handle('save-settings', (_event, changes: unknown) => saveSettings(changes))

// The editor's saved work (see editDraft.ts)
handle('load-edit-draft', () => loadEditDraft())
handle('save-edit-draft', (_event, draft: unknown) => saveEditDraft(draft))
handle('clear-edit-draft', () => clearEditDraft())

// Every video in Videos\Wrenn, newest first (see library.ts)
handle('list-videos', () => listVideos())

// "My own prompt" templates (see customTemplates.ts)
handle('list-custom-templates', () => listCustomTemplates())
handle('save-custom-template', (_event, template: unknown) => saveCustomTemplate(template))
handle('delete-custom-template', (_event, id: unknown) => deleteCustomTemplate(id))

// "Grab from my site": screenshots, logo, colors and fonts from a website (see siteGrab/)
handle('grab-site', (_event, url: unknown) => grabSite(url))

// "Record a demo": a screen recording of a public website, scrolled with a soft cursor (see siteDemo.ts)
handle('record-site-demo', (_event, url: unknown) => recordSiteDemo(url))

// "GitHub release": the version and changes from GitHub's public API (see githubRelease.ts)
handle('read-github-release', (_event, url: unknown) => readRelease(url))

// "Your project folder" (see pickProject.ts and projectFolder.ts)
handle('pick-project', (event) => {
  const window = BrowserWindow.fromWebContents(event.sender)
  return window ? pickProject(window) : undefined
})

// Video jobs (see jobs/). Progress goes back to the window that started the job.
handle('start-job', (event, request: unknown) => startJob(event.sender, request))
handle('open-claude-in-job', (_event, jobId: unknown) => openClaudeInJob(jobId))
handle('cancel-job', (_event, jobId: unknown) => cancelJob(jobId))
handle('fix-info', (_event, video: unknown) => fixInfo(video))
handle('start-fix', (event, fix: unknown) => startFix(event.sender, fix))
handle('pick-idea', (_event, jobId: unknown, choice: unknown) => pickIdea(jobId, choice))

// "Edit my video" (see edit/). The video path comes from the page, so edit/run.ts checks it.
handle('edit-probe', async (_event, video: unknown) => probeWithLooks(checkFile(video, VIDEO_EXTS, 'video')))
handle('start-edit', (event, request: unknown) => startEdit(event.sender, request))
handle('cancel-edit', (_event, jobId: unknown) => cancelEdit(jobId))
// The editor (see edit/sounds.ts): "Cut pauses", Wrenn's songs and effects, and voice recordings
handle('edit-pauses', (_event, video: unknown) => pausesFor(video))
handle('edit-sounds', () => listEditSounds())
handle('speech-model', async () => ({ ready: await modelReady(), mb: MODEL_MB }))
handle('speak-text', (_event, text: unknown, voice: unknown) => speakText(text, voice))
handle('save-recording', (_event, data: unknown) => saveRecording(data))
// Mac asks the user once before an app can use the microphone. Windows asks in its own settings.
handle('ask-microphone', async () => {
  if (!isMac) return true
  return systemPreferences.askForMediaAccess('microphone')
})

let mainWindow: BrowserWindow | undefined
// True once the whole app is closing, not only its window
let quitting = false

// Asks the page to save the editor's last change now, and waits until it's on the disk
async function saveLastEdit(window: BrowserWindow): Promise<void> {
  await window.webContents.executeJavaScript("window.dispatchEvent(new Event('wrenn-closing')); true")
  await editDraftSaved()
}

// Closing the window stops the video that's being made, so ask first. True: close anyway.
async function closeAnyway(window: BrowserWindow): Promise<boolean> {
  if (!anyJobRunning() && !anyEditRunning()) return true
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Wrenn',
    message: "Your video isn't finished yet",
    detail: 'If you close Wrenn now, it stops making your video.',
    buttons: ['Keep making it', 'Close Wrenn'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  })
  return response === 1
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Wrenn',
    // Cream, so there's no white flash before the page loads
    backgroundColor: '#fcfcfa',
    autoHideMenuBar: true,
    // App icon, exported from brand/mascot/app-icon.svg
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Safety settings, written out so a later edit can't turn them off by accident:
      // the page can't use Node, and it only talks to us through the preload bridge.
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true
    }
  })

  window.on('ready-to-show', () => {
    window.show()
    // Look for a newer Wrenn a few seconds later (installed app only, see updates.ts)
    startUpdateChecks()
  })

  // Links that try to open a new window go to the normal browser, but only https links
  window.webContents.setWindowOpenHandler((details) => {
    try {
      if (new URL(details.url).protocol === 'https:') shell.openExternal(details.url)
    } catch {
      // Not a valid URL: ignore it
    }
    return { action: 'deny' }
  })

  // The app window never leaves the app (for example when a file is dropped outside a drop box)
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })

  reloadAfterCrash(window)

  // The editor saves a moment after each change. Closing inside that moment waits for the save,
  // 2 seconds at most, so a page that hangs can still be closed.
  let closing = false
  window.on('close', (event) => {
    event.preventDefault()
    if (closing) return
    closing = true
    void (async () => {
      // Quitting already stopped the videos (before-quit), so there's nothing left to ask
      if (!quitting && !(await closeAnyway(window))) {
        closing = false
        return
      }
      await Promise.race([saveLastEdit(window).catch(() => {}), sleep(2000)])
      window.destroy()
      // Holding the window open stopped the quit, so ask again
      if (quitting) app.quit()
    })()
  })

  // Closing Wrenn's window closes Wrenn. A video being rendered has its own hidden window, so
  // without this Wrenn would keep running with nothing on screen. (Mac apps stay in the Dock.)
  window.on('closed', () => {
    mainWindow = undefined
    if (!isMac) app.quit()
  })

  // In dev, load the Vite server (hot reload). In the built app, load the file.
  if (devServer) void window.loadURL(devServer)
  else void window.loadFile(PAGE_FILE)
  mainWindow = window
}

// Someone opened Wrenn again: show the window that's already there
app.on('second-instance', () => {
  if (!mainWindow) {
    // Mac only: Wrenn can be open with its window closed
    if (isMac) createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
})

app.whenReady().then(() => {
  // The second Wrenn is on its way out: it must not touch the first one's files
  if (!firstWrenn) return

  // Same as appId in electron-builder.yml. Windows needs it to show notifications (notify.ts).
  electronApp.setAppUserModelId('com.wrenn.app')

  // Serve finished videos to the screens at wrenn-media://video/<file name> (see media.ts)
  registerMediaHandler()

  // The microphone and full screen, nothing else (see permissions.ts)
  setPermissions(session.defaultSession)

  // Delete job folders older than a week (in the background, never blocks the app)
  void cleanOldJobs()
  void cleanOldGrabs()
  void cleanPartFiles()

  // F12 opens DevTools in dev, and reload shortcuts are off in the built app
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    if (!mainWindow) createWindow()
  })
})

// Stop any waiting or rendering jobs. Their folders stay on disk.
app.on('before-quit', () => {
  quitting = true
  stopAllJobs()
  stopAllEdits()
})

app.on('window-all-closed', () => {
  if (!isMac) {
    app.quit()
  }
})
