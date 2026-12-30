import { useEffect, useState } from 'react'
import type { Settings } from '../data'

// The settings file. onLoaded runs once, right after it's read (App picks the first screen then).
export function useSettings(onLoaded: (settings: Settings) => void) {
  // Null until the settings file is read, so the wrong first screen never flashes
  const [settings, setSettings] = useState<Settings | null>(null)

  // Read the settings file once, then pick the first screen
  useEffect(() => {
    let alive = true
    window.api
      .getSettings()
      .catch(
        (): Settings => ({
          setupDone: false,
          voiceoverKey: '',
          ai: 'claude',
          model: 'opus',
          lookCheck: true,
          ideasFirst: true,
          watermark: true,
          freeProvider: 'openrouter',
          openrouterKey: '',
          geminiKey: ''
        })
      )
      .then((loaded) => {
        if (!alive) return
        setSettings(loaded)
        onLoaded(loaded)
      })
    return () => {
      alive = false
    }
    // Once, when the app opens (onLoaded is left out on purpose)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function saveSettings(changes: Partial<Settings>) {
    setSettings(await window.api.saveSettings(changes))
  }

  return { settings, setSettings, saveSettings }
}
