import { Button } from '../components/Button'
import { Toggle } from '../components/Toggle'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { FileDrop } from '../components/FileDrop'
import { VoiceRecorder } from '../components/VoiceRecorder'
import { ScreenTitle } from '../components/ScreenTitle'
import { SizePicker } from '../components/SizePicker'
import { aiVoiceChoices, lengths, musicChoices, songTypes, vibes, voiceChoices, type TemplateDraft } from '../data'
import { rulesFor } from '../../../shared/templates'

type Props = {
  draft: TemplateDraft
  onChange: (changes: Partial<TemplateDraft>) => void
  // True when an ElevenLabs key is saved in Settings
  hasElevenLabsKey: boolean
  onOpenSettings: () => void
  onBack: () => void
  onNext: () => void
}

// Step 2 of the template path: size, length, vibe, music and voice.
export function TemplateOptions({ draft, onChange, hasElevenLabsKey, onOpenSettings, onBack, onNext }: Props) {
  const needsSong = draft.music === 'own' && draft.musicFile.length === 0
  const needsKey = draft.music === 'elevenlabs' && !hasElevenLabsKey
  const needsRecording = draft.voice === 'own' && draft.voiceFile.length === 0
  const needsVoiceKey = draft.voice === 'ai' && !hasElevenLabsKey
  const ready = !needsSong && !needsKey && !needsRecording && !needsVoiceKey
  // Says why Next is greyed out
  const why = needsSong
    ? 'Add your song, or pick other music.'
    : needsKey
      ? 'Add your ElevenLabs key, or pick other music.'
      : needsRecording
        ? 'Add or record your voiceover, or pick another voice option.'
        : needsVoiceKey
          ? 'Add your ElevenLabs key, or pick another voice option.'
          : ''
  // Each template offers its own lengths (a logo reveal is always short)
  const { lengths: offered, needs } = rulesFor(draft.templateId)
  // "Talk + subtitles": the talk is the voice, and the length is the most it can be
  const talk = needs === 'talk'

  return (
    <div className="mx-auto w-full max-w-[896px]">
      <ScreenTitle title="How should it look?" step="Step 2 of 3" onBack={onBack} />

      <div className="flex flex-col gap-xl">
        <SizePicker value={draft.size} onChange={(size) => onChange({ size })} />
        <div className="flex flex-col gap-sm">
          <ChoiceGroup
            legend={talk ? 'Longest it can be' : 'Length'}
            name="length"
            value={draft.length}
            onChange={(length) => onChange({ length })}
            options={lengths.filter((l) => offered.includes(l.id))}
          />
          {talk && (
            <p className="text-[0.9375rem] text-navy-body">Your video is as long as your talk. A longer talk is cut at this length.</p>
          )}
        </div>
        <ChoiceGroup
          legend="Vibe"
          name="vibe"
          columns="grid-cols-4"
          value={draft.vibe}
          onChange={(vibe) => onChange({ vibe })}
          options={vibes}
        />

        <div className="flex flex-col gap-md">
          <ChoiceGroup
            legend="Music"
            name="music"
            columns="grid-cols-4"
            value={draft.music}
            onChange={(music) => onChange({ music })}
            options={musicChoices}
          />

          {/* Right below the choice it belongs to, one column */}
          {draft.music === 'own' && (
            <FileDrop
              label="Your song"
              hint="One song. Wrenn trims it to the video and fades it out."
              accept={songTypes}
              typeHint="an MP3, WAV or M4A song"
              files={draft.musicFile}
              onFiles={(musicFile) => onChange({ musicFile })}
            />
          )}

          {/* Always on the page so screen readers hear the line when it appears */}
          <div aria-live="polite">
            {needsKey && (
              <p className="text-[0.9375rem] text-navy-body">
                To make a new song, Wrenn needs your ElevenLabs key.{' '}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-6 cursor-pointer items-center rounded-sm font-semibold text-navy underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  Add it in Settings
                </button>
              </p>
            )}
          </div>
        </div>

        {!talk && (
        <div className="flex flex-col gap-md">
          <ChoiceGroup
            legend="Voiceover"
            name="voice"
            value={draft.voice}
            onChange={(voice) => onChange({ voice })}
            options={voiceChoices}
          />

          {/* Right below the choice it belongs to, one column */}
          {draft.voice === 'own' && (
            <>
              <FileDrop
                label="Your voiceover"
                hint="One recording. It plays from the start and the music goes quieter under it. If it's longer than the video, it fades out at the end."
                accept={songTypes}
                typeHint="an MP3, WAV or M4A recording"
                files={draft.voiceFile}
                onFiles={(voiceFile) => onChange({ voiceFile })}
              />
              <VoiceRecorder file={draft.voiceFile[0]} onFile={(file) => onChange({ voiceFile: file ? [file] : [] })} />
            </>
          )}

          {draft.voice === 'ai' && hasElevenLabsKey && (
            <>
              <p className="text-[0.9375rem] text-navy-body">
                The AI writes a short script for your scenes, and ElevenLabs reads it. It uses your ElevenLabs credits.
              </p>
              <ChoiceGroup
                legend="Voice"
                name="ai-voice"
                columns="grid-cols-4"
                value={draft.aiVoice}
                onChange={(aiVoice) => onChange({ aiVoice })}
                options={aiVoiceChoices}
              />
            </>
          )}

          {/* Always on the page so screen readers hear the line when it appears */}
          <div aria-live="polite">
            {needsVoiceKey && (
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
            )}
          </div>

          {draft.voice !== 'none' && (
            <Toggle
              label="Add subtitles"
              hint="Wrenn writes down the voiceover and shows it as text, for people watching on mute."
              checked={draft.voiceSubtitles}
              onChange={(voiceSubtitles) => onChange({ voiceSubtitles })}
            />
          )}
        </div>
        )}
      </div>

      <div className="mt-xl flex items-center justify-end gap-md">
        {/* Says why Next is greyed out. Always on the page so the change is announced. */}
        <p aria-live="polite" className="text-[0.9375rem] text-navy-body">
          {why}
        </p>
        <Button onClick={onNext} disabled={!ready}>
          Next
        </Button>
      </div>
    </div>
  )
}
