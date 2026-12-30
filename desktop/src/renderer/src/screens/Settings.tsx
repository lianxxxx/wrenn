import { ScreenTitle } from '../components/ScreenTitle'
import type { AiId, FreeProvider, Settings as SettingsData } from '../../../preload'
import { AiSection } from '../settings/AiSection'
import { FreeModelPicker } from '../settings/FreeModelPicker'
import { ModelPicker } from '../settings/ModelPicker'
import { OutputFolder } from '../settings/OutputFolder'
import { ThemeChoice } from '../settings/ThemeChoice'
import { VideoSwitches } from '../settings/VideoSwitches'
import { VoiceoverKey } from '../settings/VoiceoverKey'

type Props = {
  // Which AI makes the videos, and its model. Both save right away when changed.
  ai: AiId
  model: string
  onChangeAi: (ai: AiId) => Promise<void>
  onChangeModel: (model: string) => Promise<void>
  // Look check: the AI looks at stills of its video and fixes what looks bad. Saves right away.
  ideasFirst: boolean
  onChangeIdeasFirst: (ideasFirst: boolean) => Promise<void>
  lookCheck: boolean
  onChangeLookCheck: (lookCheck: boolean) => Promise<void>
  watermark: boolean
  onChangeWatermark: (watermark: boolean) => Promise<void>
  voiceoverKey: string
  // Saves the key to the settings file. Resolves when it's saved.
  onSaveKey: (key: string) => Promise<void>
  // Where videos go, e.g. C:\Users\Lian\Videos\Wrenn
  outputFolder: string
  // The free AI's service and saved keys, and a save for them (right away)
  freeProvider: FreeProvider
  openrouterKey: string
  geminiKey: string
  onSaveFree: (changes: Partial<SettingsData>) => Promise<void>
}

// The Settings screen, one column. Each part is its own file in settings/.
export function Settings({
  ai,
  model,
  onChangeAi,
  onChangeModel,
  ideasFirst,
  onChangeIdeasFirst,
  lookCheck,
  onChangeLookCheck,
  watermark,
  onChangeWatermark,
  voiceoverKey,
  onSaveKey,
  outputFolder,
  freeProvider,
  openrouterKey,
  geminiKey,
  onSaveFree
}: Props) {
  return (
    <div className="mx-auto w-full max-w-[672px]">
      <ScreenTitle title="Settings" />

      <div className="flex flex-col gap-xl">
        <AiSection
          ai={ai}
          onChangeAi={onChangeAi}
          freeProvider={freeProvider}
          openrouterKey={openrouterKey}
          geminiKey={geminiKey}
          onSaveFree={onSaveFree}
        />

        {ai === 'free' ? (
          // key: a fresh list when the service changes
          <FreeModelPicker key={freeProvider} provider={freeProvider} model={model} onChange={onChangeModel} />
        ) : (
          <ModelPicker ai={ai} model={model} onChange={onChangeModel} />
        )}

        <VideoSwitches
          ideasFirst={ideasFirst}
          onChangeIdeasFirst={onChangeIdeasFirst}
          lookCheck={lookCheck}
          onChangeLookCheck={onChangeLookCheck}
          watermark={watermark}
          onChangeWatermark={onChangeWatermark}
        />
        <VoiceoverKey voiceoverKey={voiceoverKey} onSaveKey={onSaveKey} />
        <OutputFolder outputFolder={outputFolder} />
        <ThemeChoice />
      </div>
    </div>
  )
}
