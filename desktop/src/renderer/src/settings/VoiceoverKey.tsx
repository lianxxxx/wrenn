import { useState } from 'react'
import { TextField } from '../components/TextField'
import { keyWarning } from '../elevenlabsKey'

type Props = {
  voiceoverKey: string
  // Saves the key to the settings file. Resolves when it's saved.
  onSaveKey: (key: string) => Promise<void>
}

// The ElevenLabs key. It saves when you click away from the box.
export function VoiceoverKey({ voiceoverKey, onSaveKey }: Props) {
  // The key being typed
  const [key, setKey] = useState(voiceoverKey)
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')

  async function saveKey() {
    if (key === voiceoverKey) return
    try {
      await onSaveKey(key)
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }

  return (
    <div>
      <TextField
        label="ElevenLabs key (optional)"
        hint="Lets ElevenLabs make a new song or read an AI voiceover for your videos. Your key stays on this computer and saves when you click away."
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste your key here"
        warning={keyWarning(key)}
        value={key}
        onChange={(e) => {
          setKey(e.target.value)
          setSaveState('idle')
        }}
        onBlur={saveKey}
      />
      <p className="mt-xs min-h-[1.25rem] text-[0.8125rem] font-semibold text-navy-body" aria-live="polite">
        {saveState === 'saved' ? 'Saved' : saveState === 'error' ? "Couldn't save. Try again." : ''}
      </p>
    </div>
  )
}
