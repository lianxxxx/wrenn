import { useEffect, useState } from 'react'
import type { CustomTemplate } from '../data'
import { emptyCustomForm } from '../screens/CustomTemplateForm'

// The user's "My own prompt" templates, saved on this computer
export function useCustomTemplates() {
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([])
  // What's typed in the "My own prompt" form. Kept here, so leaving the page doesn't lose a long prompt.
  const [customForm, setCustomForm] = useState(emptyCustomForm)

  // Read once when the app opens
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

  return { customTemplates, setCustomTemplates, customForm, setCustomForm }
}
