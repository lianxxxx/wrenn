import { app, clipboard, shell, BrowserWindow, ipcMain, session, systemPreferences } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { helperFor } from './ai'
import { fixMacPath } from './ai/shell'
import { checkKey as checkFreeKey, freeModels } from './ai/free'
import { isAiId, isFreeProvider } from '../shared/models'
import { deleteCustomTemplate, listCustomTemplates, saveCustomTemplate } from './customTemplates'
import { cancelJob, cleanOldJobs, openClaudeInJob, startJob, stopAllJobs } from './jobs'
import { clearEditDraft, loadEditDraft, saveEditDraft } from './editDraft'
import { launchPackFolder, outputDir, listVideos, videoPathFor } from './library'
import { makeLaunchPack } from './launchPack'
import { readRelease } from './githubRelease'
import { recordSiteDemo } from './siteDemo'
import { getFfmpegPath } from './render/render'
import { registerMediaHandler, registerMediaScheme } from './media'
import { getSettings, saveSettings } from './settings'
import { cleanOldGrabs, grabSite } from './siteGrab'
import { probeWithLooks } from './edit/probe'
import { cancelEdit, checkFile, cleanPartFiles, pausesFor, startEdit, stopAllEdits, VIDEO_EXTS } from './edit/run'
import { listEditSounds, saveRecording, speakText } from './edit/sounds'
import { MODEL_MB, modelReady } from './subtitles/model'
import { startUpdateChecks } from './updates'

// Test-only: Playwright tests point settings at a temp folder, so they never touch real settings
if (process.env.WRENN_TEST_USER_DATA) app.setPath('userData', process.env.WRENN_TEST_USER_DATA)

// Mac: an app opened from Finder doesn't get the terminal's PATH, so add the usual tool folders
// (Claude Code, Codex, Homebrew, node). Does nothing on Windows.
fixMacPath()

// The wrenn-media:// address for playing videos has to be announced before the app is ready
registerMediaScheme()

// ---------------------------------------------------------------------------
// Actions the screens can ask for (see the bridge in preload/index.ts).
// Everything a screen sends is checked here or in the module it goes to.
// ---------------------------------------------------------------------------

// The AI calls take which AI ("claude", "codex" or "free", see ai/). The name comes from the page,
// so anything else is ignored: it checks as "not installed" and never installs or opens anything.
// Is that AI installed and signed in?
ipcMain.handle('check-ai', (_event, ai: unknown) =>
  isAiId(ai) ? helperFor(ai).check() : { installed: false, signedIn: false }
)
// Opens the AI's own sign-in, so the user signs in themselves
ipcMain.handle('open-ai-sign-in', async (_event, ai: unknown) => {
  if (isAiId(ai)) await helperFor(ai).openSignIn()
})
// Installs the AI with its maker's own installer, hidden. Only one install of each runs at a time.
ipcMain.handle('install-ai', (_event, ai: unknown) =>
  isAiId(ai) ? helperFor(ai).install() : { ok: false, message: "Wrenn doesn't know that AI." }
)

// The free AI (see ai/free.ts). The provider name comes from the page, so anything else is
// turned down. The key goes only to that provider and is never logged.
ipcMain.handle('check-free-key', (_event, provider: unknown, key: unknown) => {
  if (!isFreeProvider(provider) || typeof key !== 'string' || key.length > 500) return "Wrenn doesn't know that key."
  return checkFreeKey(provider, key)
})
// The free models to pick from. Gemini's list needs the saved key. [] when it can't be fetched.
ipcMain.handle('free-models', async (_event, provider: unknown) => {
  if (!isFreeProvider(provider)) return []
  const settings = await getSettings()
  try {
    return await freeModels(provider, provider === 'gemini' ? settings.geminiKey : settings.openrouterKey)
  } catch {
    return []
  }
})

// Where finished videos go: Videos\Wrenn (outputDir makes it if it's missing), opened in File Explorer.
// The main process owns this path: the screens never send a path to open.
// Returns an error message, or an empty string if it worked.
ipcMain.handle('open-output-folder', () => shell.openPath(outputDir()))

// The Copy buttons on the Done screen (post captions). Plain text, not too long.
ipcMain.handle('copy-text', (_event, text: unknown) => {
  if (typeof text === 'string' && text.length <= 10_000) clipboard.writeText(text)
})

// Launch pack: a README loop and share pictures, in a folder next to the video (see launchPack.ts).
// The screens send the video's file name only; the main process finds the path.
// One at a time per video, so two quick clicks can't make the same folder at once.
const makingPacks = new Set<string>()
ipcMain.handle('make-launch-pack', async (_event, fileName: unknown) => {
  const video = await videoPathFor(fileName)
  if (makingPacks.has(video)) throw new Error('Wrenn is already making the launch pack for this video.')
  makingPacks.add(video)
  try {
    await makeLaunchPack(video, launchPackFolder(video), getFfmpegPath())
  } finally {
    makingPacks.delete(video)
  }
})
ipcMain.handle('open-launch-pack', async (_event, fileName: unknown) => shell.openPath(launchPackFolder(await videoPathFor(fileName))))

// Settings saved on this computer (see settings.ts)
ipcMain.handle('get-settings', () => getSettings())
ipcMain.handle('save-settings', (_event, changes: unknown) => saveSettings(changes))

// The editor's saved work (see editDraft.ts)
ipcMain.handle('load-edit-draft', () => loadEditDraft())
ipcMain.handle('save-edit-draft', (_event, draft: unknown) => saveEditDraft(draft))
ipcMain.handle('clear-edit-draft', () => clearEditDraft())

// Every video in Videos\Wrenn, newest first (see library.ts)
ipcMain.handle('list-videos', () => listVideos())

// "My own prompt" templates (see customTemplates.ts)
ipcMain.handle('list-custom-templates', () => listCustomTemplates())
ipcMain.handle('save-custom-template', (_event, template: unknown) => saveCustomTemplate(template))
ipcMain.handle('delete-custom-template', (_event, id: unknown) => deleteCustomTemplate(id))

// "Grab from my site": screenshots, logo, colors and fonts from a website (see siteGrab.ts)
ipcMain.handle('grab-site', (_event, url: unknown) => grabSite(url))

// "Record a demo": a screen recording of a public website, scrolled with a soft cursor (see siteDemo.ts)
ipcMain.handle('record-site-demo', (_event, url: unknown) => recordSiteDemo(url))

// "GitHub release": the version and changes from GitHub's public API (see githubRelease.ts)
ipcMain.handle('read-github-release', (_event, url: unknown) => readRelease(url))

// Video jobs (see jobs.ts). Progress goes back to the window that started the job.
ipcMain.handle('start-job', (event, request: unknown) => startJob(event.sender, request))
ipcMain.handle('open-claude-in-job', (_event, jobId: unknown) => openClaudeInJob(jobId))
ipcMain.handle('cancel-job', (_event, jobId: unknown) => cancelJob(jobId))

// "Edit my video" (see edit/). The video path comes from the page, so edit/run.ts checks it.
ipcMain.handle('edit-probe', async (_event, video: unknown) => probeWithLooks(checkFile(video, VIDEO_EXTS, 'video')))
ipcMain.handle('start-edit', (event, request: unknown) => startEdit(event.sender, request))
ipcMain.handle('cancel-edit', (_event, jobId: unknown) => cancelEdit(jobId))
// The editor (see edit/sounds.ts): "Cut pauses", Wrenn's songs and effects, and voice recordings
ipcMain.handle('edit-pauses', (_event, video: unknown) => pausesFor(video))
ipcMain.handle('edit-sounds', () => listEditSounds())
ipcMain.handle('speech-model', async () => ({ ready: await modelReady(), mb: MODEL_MB }))
ipcMain.handle('speak-text', (_event, text: unknown, voice: unknown) => speakText(text, voice))
ipcMain.handle('save-recording', (_event, data: unknown) => saveRecording(data))
// Mac asks the user once before an app can use the microphone. Windows asks in its own settings.
ipcMain.handle('ask-microphone', async () => {
  if (process.platform !== 'darwin') return true
  return systemPreferences.askForMediaAccess('microphone')
})

function createWindow(): void {
  const mainWindow = new BrowserWindow({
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

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
    // Look for a newer Wrenn a few seconds later (installed app only, see updates.ts)
    startUpdateChecks()
  })

  // Links that try to open a new window go to the normal browser, but only https links
  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      if (new URL(details.url).protocol === 'https:') shell.openExternal(details.url)
    } catch {
      // Not a valid URL: ignore it
    }
    return { action: 'deny' }
  })

  // The app window never leaves the app (for example when a file is dropped outside a drop box)
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault()
  })

  // In dev, load the Vite server (hot reload). In the built app, load the file.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // Same as appId in electron-builder.yml. Windows needs it to show notifications (notify.ts).
  electronApp.setAppUserModelId('com.wrenn.app')

  // Serve finished videos to the screens at wrenn-media://video/<file name> (see media.ts)
  registerMediaHandler()

  // The editor records a voiceover with the microphone. Only sound is allowed: never the camera
  // or the screen. Everything else keeps Electron's normal answer.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (permission === 'media') {
      const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
      callback(types.length > 0 && types.every((t) => t === 'audio'))
      return
    }
    callback(true)
  })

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
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Stop any waiting or rendering jobs. Their folders stay on disk.
app.on('before-quit', () => {
  stopAllJobs()
  stopAllEdits()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
