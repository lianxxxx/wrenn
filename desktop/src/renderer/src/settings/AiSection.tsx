import { useState } from 'react'
import type { AiId, FreeProvider, Settings } from '../../../preload'
import { AI_COPY } from '../aiCopy'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { FreeAiSetup } from '../components/FreeAiSetup'
import { AiCheck } from './AiCheck'

type Props = {
  // Saves right away when changed
  ai: AiId
  onChangeAi: (ai: AiId) => Promise<void>
  // The free AI's service and saved keys, and a save for them (right away)
  freeProvider: FreeProvider
  openrouterKey: string
  geminiKey: string
  onSaveFree: (changes: Partial<Settings>) => Promise<void>
}

// Which AI makes the videos, and under it that AI's own setup: its status, or the free AI's keys.
export function AiSection({ ai, onChangeAi, freeProvider, openrouterKey, geminiKey, onSaveFree }: Props) {
  // Saving the AI pick failed: say so instead of snapping back without a word
  const [aiError, setAiError] = useState(false)
  return (
    <div className="flex flex-col gap-md">
      <ChoiceGroup<AiId>
        legend="Which AI makes your videos"
        name="ai"
        value={ai}
        onChange={(next) => {
          setAiError(false)
          void onChangeAi(next).catch(() => setAiError(true))
        }}
        options={[
          { id: 'claude', name: AI_COPY.claude.name },
          { id: 'codex', name: AI_COPY.codex.name },
          { id: 'free', name: AI_COPY.free.name }
        ]}
      />
      {aiError && (
        <p role="alert" className="text-[0.8125rem] font-semibold text-error">
          Couldn't save. Try again.
        </p>
      )}
      {ai === 'free' ? (
        <FreeAiSetup
          provider={freeProvider}
          openrouterKey={openrouterKey}
          geminiKey={geminiKey}
          onSave={onSaveFree}
        />
      ) : (
        // key: a fresh status card for each AI, so the old one's answer never shows for the new one
        <AiCheck key={ai} ai={ai} />
      )}
    </div>
  )
}
