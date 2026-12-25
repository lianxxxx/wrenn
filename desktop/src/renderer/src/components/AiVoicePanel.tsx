import { aiVoiceChoices } from '../data'
import { MAX_VOICE_TEXT } from '../../../shared/limits'
import type { AiVoiceId } from '../../../shared/voices'
import { TextArea } from './TextArea'

type Props = {
  text: string
  onText: (text: string) => void
  voice: AiVoiceId
  onVoice: (voice: AiVoiceId) => void
  // Reads the text and puts it on the timeline
  onMake: () => void
  // True while ElevenLabs reads it
  making: boolean
  disabled: boolean
  // True when an ElevenLabs key is saved in Settings
  hasKey: boolean
  onOpenSettings: () => void
  buttonClass: string
  selectClass: string
}

// The AI voice in the editor's Voice tab: type what it says, pick who says it.
export function AiVoicePanel({ text, onText, voice, onVoice, onMake, making, disabled, hasKey, onOpenSettings, buttonClass, selectClass }: Props) {
  if (!hasKey) {
    return (
      <p className="text-[0.9375rem] text-navy-body">
        For an AI voice, Wrenn needs your ElevenLabs key.{' '}
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex min-h-6 cursor-pointer items-center rounded-sm font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          Add it in Settings
        </button>
      </p>
    )
  }
  return (
    <>
      <TextArea
        label="What should it say?"
        hint="ElevenLabs reads it out loud. It uses your ElevenLabs credits."
        value={text}
        maxLength={MAX_VOICE_TEXT}
        onChange={(e) => onText(e.target.value)}
      />
      <label className="flex flex-col gap-xs">
        <span className="text-[0.9375rem] font-semibold text-navy">AI voice</span>
        <select className={selectClass} value={voice} onChange={(e) => onVoice(e.target.value as AiVoiceId)}>
          {aiVoiceChoices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.hint.toLowerCase()})
            </option>
          ))}
        </select>
      </label>
      <div>
        {/* Not "disabled" while it works: that would throw keyboard focus off the button */}
        <button type="button" className={`${buttonClass} aria-disabled:cursor-not-allowed aria-disabled:opacity-40`} onClick={() => !making && onMake()} disabled={(disabled && !making) || !text.trim()} aria-disabled={making}>
          {making ? 'Making the voice...' : 'Make the voice'}
        </button>
      </div>
    </>
  )
}
