import { useState } from 'react'
import { ChoiceGroup } from '../components/ChoiceGroup'

type Theme = 'light' | 'dark'

// Light is the default. The choice is saved so it sticks next time (see theme.ts).
function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem('theme', theme)
  } catch {
    // Storage can be blocked; the switch still works until Wrenn closes
  }
}

// Light or dark, for the app itself
export function ThemeChoice() {
  const [theme, setTheme] = useState<Theme>(
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )
  return (
    <ChoiceGroup
      legend="Look"
      name="theme"
      columns="grid-cols-2"
      value={theme}
      onChange={(next) => {
        setTheme(next)
        applyTheme(next)
      }}
      options={[
        { id: 'light', name: 'Light' },
        { id: 'dark', name: 'Dark' }
      ]}
    />
  )
}
