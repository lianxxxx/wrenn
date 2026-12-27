import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { AiVoicePanel } from '../components/AiVoicePanel'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { MoreIcon, MusicIcon, SubtitlesIcon, TextIcon, VoiceIcon } from '../components/EditorIcons'
import { HandCircle } from '../components/HandCircle'
import { SubtitleOptions } from '../components/SubtitleOptions'
import { TextPanel } from '../components/TextPanel'
import { Toggle } from '../components/Toggle'
import { editLooks, sizes, songTypes, vibes, type EditDraft, type EditorTab, type EditorTimeline, type EditProbe } from '../data'
import { clock } from '../editorMedia'
import { CompactChoice, FileButton, selectClass, SubSection, TOOL, TOOL_RECORDING, Volume } from './controls'
import type { EditorSounds } from './useEditorSounds'

// The side panel's tabs, like a video app's tool tabs: one thing at a time
const PANEL_TABS: { id: EditorTab; name: string; icon: ReactNode }[] = [
  { id: 'voice', name: 'Voice', icon: <VoiceIcon /> },
  { id: 'music', name: 'Music', icon: <MusicIcon /> },
  { id: 'text', name: 'Text', icon: <TextIcon /> },
  { id: 'subtitles', name: 'Subtitles', icon: <SubtitlesIcon /> },
  { id: 'more', name: 'More', icon: <MoreIcon /> }
]

// The button that folds and opens the side panel. Same round style as the main sidebar's menu button
const PANEL_TOGGLE =
  'press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-navy-body hover:bg-navy/5 hover:text-navy'
// A box with a column on the right: "the side panel"
const PANEL_ICON = (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M15 4v16" />
  </svg>
)

type Props = {
  tab: EditorTab
  setTab: (tab: EditorTab) => void
  draft: EditDraft
  timeline: EditorTimeline
  probe: EditProbe
  onChange: (changes: Partial<EditDraft>) => void
  setTimeline: (timeline: EditorTimeline) => void
  sounds: EditorSounds
  addText: () => void
  // Saving is starting, and: anything the tools should wait for
  starting: boolean
  busy: boolean
  hasElevenLabsKey: boolean
  onOpenSettings: () => void
  watermark: boolean
  changeWatermark: (on: boolean) => void
}

// The side panel: tabs on top, one column under them, scrolls on its own. It can fold into a
// thin strip of icons, so the preview gets more room.
export function EditorPanel(props: Props) {
  const { tab, setTab } = props
  const [panelOpen, setPanelOpen] = useState(true)
  const panelRef = useRef<HTMLElement>(null)

  // Folding and opening swaps every button here. Used from the keyboard: the focus moves to the
  // button that took its place. (Not after a mouse click: then Space should keep playing the video.)
  const focusNext = useRef('')
  useEffect(() => {
    if (focusNext.current) panelRef.current?.querySelector<HTMLElement>(focusNext.current)?.focus()
    focusNext.current = ''
  }, [panelOpen])
  function fold(e: MouseEvent<HTMLElement>, open: boolean, next = '[data-panel-toggle]') {
    if (e.currentTarget.matches(':focus-visible')) focusNext.current = next
    setPanelOpen(open)
  }

  // Tabs work like tabs everywhere: Tab goes to the open one, the arrow keys go to the others
  function moveTab(e: KeyboardEvent) {
    const now = PANEL_TABS.findIndex((t) => t.id === tab)
    const last = PANEL_TABS.length - 1
    const next = { ArrowRight: now === last ? 0 : now + 1, ArrowLeft: now === 0 ? last : now - 1, Home: 0, End: last }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setTab(PANEL_TABS[next].id)
    panelRef.current?.querySelector<HTMLElement>(`#tab-${PANEL_TABS[next].id}`)?.focus()
  }

  // Folded: a rail like the main sidebar's small one (no box, label under the icon, a circle
  // around the open tab). Clicking a tab opens the panel there
  if (!panelOpen) {
    return (
      <aside ref={panelRef} className="flex w-[80px] shrink-0 flex-col items-center gap-xs" aria-label="Editor options">
        <button
          type="button"
          data-panel-toggle
          onClick={(e) => fold(e, true)}
          aria-label="Show the side panel"
          title="Show the side panel"
          className={PANEL_TOGGLE}
        >
          {PANEL_ICON}
        </button>
        {PANEL_TABS.map((t) => {
          const isOpen = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              aria-current={isOpen || undefined}
              onClick={(e) => {
                setTab(t.id)
                fold(e, true, `#tab-${t.id}`)
              }}
              className={`press relative flex w-full cursor-pointer flex-col items-center gap-[2px] rounded-md px-xs py-sm text-center text-[0.75rem] font-semibold leading-tight ${isOpen ? 'text-navy' : 'text-navy-body hover:bg-navy/5 hover:text-navy'}`}
            >
              {/* The landing page's hand-drawn circle around the open tab */}
              {isOpen && <HandCircle className="inset-x-1 inset-y-0.5 h-[calc(100%-4px)] w-[calc(100%-8px)]" />}
              {t.icon}
              <span>{t.name}</span>
            </button>
          )
        })}
      </aside>
    )
  }

  return (
    <aside ref={panelRef} className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-lg border-2 border-line bg-card" aria-label="Editor options">
      {/* The fold button first, like the menu button before the main sidebar, then the tabs */}
      <div className="flex shrink-0 items-center gap-xs border-b-2 border-line p-sm">
        <button
          type="button"
          data-panel-toggle
          onClick={(e) => fold(e, false)}
          aria-label="Hide the side panel"
          title="Hide the side panel"
          className={PANEL_TOGGLE}
        >
          {PANEL_ICON}
        </button>
        <div role="tablist" aria-label="Editor tools" onKeyDown={moveTab} className="grid min-w-0 flex-1 grid-cols-5 gap-xs">
          {PANEL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              // Only the open tab has its panel on the page
              aria-controls={tab === t.id ? `panel-${t.id}` : undefined}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`press relative flex cursor-pointer flex-col items-center gap-1 rounded-md px-xs py-sm text-[0.8125rem] font-semibold transition-colors duration-150 ${tab === t.id ? 'text-navy' : 'text-navy-body hover:bg-navy/5 hover:text-navy'}`}
            >
              {/* The landing page's hand-drawn circle around the open tab */}
              {tab === t.id && <HandCircle className="inset-0 h-full w-full" />}
              {t.icon}
              {t.name}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-md">
        {tab === 'voice' && <VoiceTab {...props} />}
        {tab === 'music' && <MusicTab {...props} />}
        {/* Subtitles: written down and burned in when the video is saved (main/subtitles/) */}
        {tab === 'subtitles' && (
          <div role="tabpanel" id="panel-subtitles" aria-labelledby="tab-subtitles" data-slot="subtitles">
            <SubtitleOptions
              value={props.draft.subtitles}
              onChange={(subtitles) => props.onChange({ subtitles })}
              still={props.probe.looks.find((l) => l.id === 'none')?.still}
            />
          </div>
        )}
        {tab === 'text' && (
          <div role="tabpanel" id="panel-text" aria-labelledby="tab-text">
            <TextPanel count={(props.timeline.text ?? []).length} onAdd={props.addText} disabled={props.busy} />
          </div>
        )}
        {tab === 'more' && <MoreTab {...props} />}
      </div>
    </aside>
  )
}

function VoiceTab({ sounds, starting, busy, hasElevenLabsKey, onOpenSettings }: Props) {
  return (
    <div role="tabpanel" id="panel-voice" aria-labelledby="tab-voice" className="flex flex-col gap-md">
      <p className="text-[0.8125rem] font-medium text-navy-body">Starts at the playhead. Drag it on the timeline to move it.</p>
      <div className="flex flex-wrap gap-sm">
        <FileButton label="Upload a voiceover" accept={songTypes} onFile={(f) => sounds.addOwnFile('voice', f)} disabled={busy} />
        <button type="button" className={sounds.recording ? TOOL_RECORDING : TOOL} onClick={() => !sounds.recordDisabled && sounds.toggleRecording()} disabled={starting} aria-disabled={sounds.recordDisabled || undefined}>
          {sounds.recording ? `Stop ${clock(sounds.recordSeconds)}` : 'Record'}
        </button>
      </div>
      <SubSection title="Or let AI say it">
        <AiVoicePanel
          text={sounds.voiceText}
          onText={sounds.setVoiceText}
          voice={sounds.aiVoice}
          onVoice={sounds.setAiVoice}
          onMake={() => void sounds.makeVoice()}
          making={sounds.makingVoice}
          disabled={busy}
          hasKey={hasElevenLabsKey}
          onOpenSettings={onOpenSettings}
          buttonClass={TOOL}
          selectClass={selectClass}
        />
      </SubSection>
    </div>
  )
}

function MusicTab({ sounds, busy }: Props) {
  // null while the list loads
  const { library } = sounds
  return (
    <div role="tabpanel" id="panel-music" aria-labelledby="tab-music" className="flex flex-col gap-md">
      {library && library.songs.length === 0 && (
        <p role="alert" className="text-[0.9375rem] font-semibold text-error">
          Wrenn couldn't find its own songs. You can still add your own.
        </p>
      )}
      <label className="flex flex-col gap-xs">
        <span className="text-[0.9375rem] font-semibold text-navy">Wrenn's music</span>
        <select className={selectClass} value={sounds.song} onChange={(e) => sounds.setSong(e.target.value)} disabled={!library?.songs.length}>
          {vibes.map((v) => (
            <optgroup key={v.id} label={v.name}>
              {library?.songs
                .filter((s) => s.vibe === v.id)
                .map((s) => (
                  <option key={s.file} value={s.file}>
                    {s.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-sm">
        <button type="button" className={TOOL} onClick={sounds.addSong} disabled={!sounds.song || busy}>
          Add song
        </button>
        <FileButton label="Your own song" accept={songTypes} onFile={(f) => sounds.addOwnFile('sound', f)} disabled={busy} />
      </div>
      <label className="mt-sm flex flex-col gap-xs">
        <span className="text-[0.9375rem] font-semibold text-navy">Sound effect</span>
        <select className={selectClass} value={sounds.effect} onChange={(e) => sounds.setEffect(e.target.value)} disabled={!library?.effects.length}>
          {library?.effects.map((s) => (
            <option key={s.file} value={s.file}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div>
        <button type="button" className={TOOL} onClick={sounds.addEffect} disabled={!sounds.effect || busy}>
          Add at playhead
        </button>
      </div>
    </div>
  )
}

// Volume, clean sound, the watermark, the color look and the size
function MoreTab({ draft, timeline, probe, onChange, setTimeline, watermark, changeWatermark }: Props) {
  const vol = (changes: Partial<EditorTimeline['volume']>) =>
    setTimeline({ ...timeline, volume: { ...timeline.volume, ...changes } })

  const stills = new Map(probe.looks.map((l) => [l.id, l.still]))
  const sizeOptions = [
    { id: 'keep' as const, name: 'As it is', hint: `${probe.width} x ${probe.height}` },
    ...sizes.map((s) => ({ id: s.id, name: `${s.name} ${s.ratio}`, hint: s.hint })),
    { id: 'all' as const, name: 'All 4 sizes', hint: 'One video for each size' }
  ]

  return (
    <div role="tabpanel" id="panel-more" aria-labelledby="tab-more" className="flex flex-col gap-lg">
      <SubSection title="Volume">
        <Volume label="Video sound" value={timeline.volume.video} onChange={(video) => vol({ video })} />
        <Volume label="Voice" value={timeline.volume.voice} onChange={(voice) => vol({ voice })} />
        <Volume label="Music & sound" value={timeline.volume.sound} onChange={(sound) => vol({ sound })} />
        <Toggle
          label="Music dips under voice"
          hint="Music and effects go quieter while someone talks."
          checked={timeline.duck}
          onChange={(duck) => setTimeline({ ...timeline, duck })}
        />
      </SubSection>

      <SubSection title="Clean sound">
        <Toggle
          label="Clean up the sound"
          hint="Less hum and hiss, and the same loudness all the way."
          checked={draft.cleanAudio}
          onChange={(cleanAudio) => onChange({ cleanAudio })}
        />
      </SubSection>

      <SubSection title="Wrenn watermark">
        <Toggle
          label="Show the Wrenn watermark"
          hint="A small watermark on the last second of your video. Same switch as in Settings."
          checked={watermark}
          onChange={changeWatermark}
        />
      </SubSection>

      <SubSection title="Color">
        <ChoiceGroup
          legend="Color look"
          hideLegend
          name="edit-look"
          columns="grid-cols-2"
          value={draft.look}
          onChange={(look) => onChange({ look })}
          options={editLooks.map((look) => {
            const still = stills.get(look.id)
            return {
              ...look,
              visual: still ? (
                <img src={still} alt="" className="aspect-video w-full rounded-sm object-cover" />
              ) : (
                <span aria-hidden className="block aspect-video w-full rounded-sm bg-line" />
              )
            }
          })}
        />
      </SubSection>

      <SubSection title="Size">
        <CompactChoice legend="Video size" name="edit-size" value={draft.size} onChange={(size) => onChange({ size })} options={sizeOptions} />
      </SubSection>
    </div>
  )
}
