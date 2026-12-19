// Dev tool: render a scene from the terminal, no app window.
// Usage (from desktop/): npm run render -- <sceneDir> <outFile> [--sound <vibe>]
// With --sound, Wrenn's own music for that vibe and the scene's sound.json are mixed in after.
// Stills instead of a video (what the look check gives the AI):
//   npm run render -- <sceneDir> <outDir> --stills 0,2.5,5
// Add --watermark to either to draw "Made with Wrenn" on the last second.
// Built by electron-vite as a second main entry (out/main/render-cli.js).

import { app } from 'electron'
import { statSync } from 'fs'
import { dirname, resolve } from 'path'
import { addSound } from '../audio'
import { renderScene, renderStills } from './render'

// Electron's argv is [electron, script, ...our arguments]
const [sceneDir, outFile, flag, value] = process.argv.slice(2)
const soundVibe = flag === '--sound' ? value || 'playful' : undefined
const stills = flag === '--stills' ? (value ?? '').split(',').map(Number) : undefined
// --watermark anywhere: add "Made with Wrenn" on the last second
const watermark = process.argv.includes('--watermark')

if (!sceneDir || !outFile || stills?.some((t) => !Number.isFinite(t))) {
  console.error('Usage: npm run render -- <sceneDir> <outFile> [--sound <vibe>]')
  console.error('   or: npm run render -- <sceneDir> <outDir> --stills 0,2.5,5')
  process.exit(1)
}

// Don't quit when the hidden capture window closes, we quit ourselves
app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  const started = Date.now()
  let lastLogged = 0

  try {
    if (stills) {
      const files = await renderStills({ sceneDir, times: stills, outDir: outFile, watermark })
      for (const file of files) console.log(file)
      app.exit(0)
      return
    }

    await renderScene({
      sceneDir,
      outFile,
      watermark,
      onProgress: (frame, total) => {
        // A line every 30 frames (and the last one) is enough to see it moving
        if (frame - lastLogged >= 30 || frame === total) {
          console.log(`frame ${frame}/${total}`)
          lastLogged = frame
        }
      }
    })

    if (soundVibe) {
      console.log(`Adding sound (${soundVibe})...`)
      const { added, note } = await addSound({
        // Any text works as the id: it only picks which of the vibe's songs to use
        jobId: resolve(sceneDir),
        jobDir: dirname(resolve(sceneDir)),
        videoFile: resolve(outFile),
        music: 'wrenn',
        vibe: soundVibe,
        // 0 = read the real length from the video
        duration: 0
      })
      console.log(added ? 'Sound added.' : 'No sound found, the video stays silent.')
      if (note) console.log(note)
    }

    const seconds = ((Date.now() - started) / 1000).toFixed(1)
    const sizeMb = (statSync(resolve(outFile)).size / 1024 / 1024).toFixed(2)
    console.log(`Done in ${seconds}s. ${resolve(outFile)} (${sizeMb} MB)`)
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
