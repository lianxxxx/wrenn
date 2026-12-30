import { useRef, useState } from 'react'
import { applyGrab, cleanError, type TemplateDraft } from '../data'

type SetDraft = (change: (draft: TemplateDraft) => TemplateDraft) => void

// "Make it for me" looks at the website by itself. This lives above the screen, so leaving and
// coming back keeps the look that's running.
export function useSiteLook(setDraft: SetDraft) {
  const [looking, setLooking] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)

  async function look(link: string): Promise<void> {
    if (running.current) return
    running.current = true
    setLooking(true)
    setError('')
    try {
      const grab = await window.api.grabSite(link)
      // They started over meanwhile: this site is not for the new video
      setDraft((d) => (d.siteUrl.trim() === link ? { ...applyGrab(d, grab), lookedAt: link } : d))
    } catch (e) {
      setError(cleanError(e))
    } finally {
      running.current = false
      setLooking(false)
    }
  }

  return { looking, error, clearError: () => setError(''), look }
}
