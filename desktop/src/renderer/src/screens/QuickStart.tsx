import { useEffect, useState } from 'react'
import { fitLength, nameFromFolder, nameFromLink, sortFiles, suggest } from '../../../shared/suggest'
import { MAX_JOB_FILES, MAX_SHORT_TEXT, MAX_SITE_URL } from '../../../shared/limits'
import { rulesFor } from '../../../shared/templates'
import { Button } from '../components/Button'
import { StoppedNote } from '../components/CancelButton'
import { ChoiceGroup } from '../components/ChoiceGroup'
import { FileDrop } from '../components/FileDrop'
import { ProjectFolder } from '../components/ProjectFolder'
import { ScreenTitle } from '../components/ScreenTitle'
import { SizePicker } from '../components/SizePicker'
import { Spinner } from '../components/Spinner'
import { TextField } from '../components/TextField'
import type { useSiteLook } from '../app/useSiteLook'
import { countDraftFiles, getSize, isGrabbed, lengths, looksLikeSite, templates, vibes, withoutGrab, type TemplateDraft } from '../data'

type Props = {
  draft: TemplateDraft
  aiName: string
  onChange: (change: (draft: TemplateDraft) => TemplateDraft) => void
  siteLook: ReturnType<typeof useSiteLook>
  onBack: () => void
  // The full steps, with the same answers
  onMoreOptions: () => void
  onGenerate: () => void
  starting: boolean
  error: string
  stopped?: boolean
}

// The templates that work with what this screen asks for
const quickTemplates = templates.filter((t) => t.available && ['screens', 'logo'].includes(rulesFor(t.id).needs))

// "Make it for me": a link, a project folder or some files, and Wrenn picks the rest.
// Its pick is one line that opens, so everything can be changed.
export function QuickStart({ draft, aiName, onChange, siteLook, onBack, onMoreOptions, onGenerate, starting, error, stopped = false }: Props) {
  const { looking, error: linkError } = siteLook
  // "Make my video" was clicked before Wrenn finished looking at the site: start right after
  const [goAfter, setGoAfter] = useState(false)
  const wide = useWide(draft.photos)

  const { needs } = rulesFor(draft.templateId)
  const link = draft.siteUrl.trim()
  const hasLink = looksLikeSite(link)
  const looked = hasLink && draft.lookedAt === link
  const screens = draft.photos.length + draft.recordings.length
  const hasSource = hasLink || draft.project !== undefined
  const hasAnything = hasSource || screens > 0 || draft.logo.length > 0
  const hasMain = needs === 'logo' ? draft.logo.length > 0 : hasSource || screens > 0
  const name = draft.brandName.trim()
  const tooMany = countDraftFiles(draft) > MAX_JOB_FILES
  const ready = hasMain && name !== '' && !tooMany

  // Wrenn's pick follows what the user gives, and never touches what they changed themselves
  const pick = suggest({
    photos: draft.photos.filter((file) => !isGrabbed(file)).length,
    recordings: draft.recordings.length,
    hasLogo: draft.logo.length > 0,
    hasSource,
    wide,
    colors: draft.site?.colors ?? []
  })
  const { own } = draft
  const templateId = own.templateId ?? pick.templateId
  const size = own.size ?? pick.size
  const length = fitLength(templateId, own.length ?? pick.length)
  const vibe = own.vibe ?? pick.vibe
  // The draft has the newest pick
  const settled = !hasAnything || (draft.templateId === templateId && draft.size === size && draft.length === length && draft.vibe === vibe)
  useEffect(() => {
    if (!settled) onChange((d) => ({ ...d, templateId, size, length, vibe }))
    // onChange is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, templateId, size, length, vibe])

  const change = (changes: TemplateDraft['own']): void => onChange((d) => ({ ...d, ...changes, own: { ...d.own, ...changes } }))

  // A name for them, unless they typed their own
  const suggestName = (d: TemplateDraft, found: string): string => d.own.brandName ?? (found || d.brandName)

  function look(): void {
    if (looking || !hasLink || looked) return
    onChange((d) => ({ ...d, brandName: suggestName(d, nameFromLink(link)) }))
    void siteLook.look(link)
  }

  function go(): void {
    if (goAfter || starting) return
    // Only a link: the video needs the pictures from it. With files or a folder, a site that won't open is no reason to stop.
    if (needs === 'screens' && hasLink && !looked && !looking && screens === 0 && !draft.project) look()
    else if (!looking) return onGenerate()
    setGoAfter(true)
  }

  useEffect(() => {
    // The colors of the site can change the pick: start with the new one
    if (!goAfter || looking || !settled) return
    setGoAfter(false)
    if (ready && (!linkError || screens > 0 || draft.project)) onGenerate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goAfter, looking, settled])

  const missing = !hasAnything
    ? 'Add a link, a folder or some files.'
    : !hasMain
      ? needs === 'logo'
        ? 'Add your logo.'
        : 'Add a link, a folder, a screenshot or a recording.'
      : name === ''
        ? 'Add your brand name.'
        : tooMany
          ? `You have ${countDraftFiles(draft)} files. Remove some: ${MAX_JOB_FILES} is the most.`
          : ''

  return (
    <div className="mx-auto w-full max-w-[640px]">
      <ScreenTitle title="Show Wrenn what you have" sub="One is enough: a link, your project folder, or a few files." onBack={onBack} />
      {stopped && <StoppedNote />}

      <div className="flex flex-col gap-xl">
        <div>
          <TextField
            label="Your website"
            hint="Wrenn takes screenshots and picks up your logo, colors and fonts."
            placeholder="e.g. https://yoursite.com"
            type="url"
            inputMode="url"
            maxLength={MAX_SITE_URL}
            value={draft.siteUrl}
            readOnly={looking}
            aria-busy={looking}
            onChange={(e) => {
              const siteUrl = e.target.value
              siteLook.clearError()
              // Another link: the pictures, logo and colors of the old one go
              onChange((d) => ({ ...(d.lookedAt === siteUrl.trim() ? d : withoutGrab(d)), siteUrl }))
            }}
            onBlur={look}
            onKeyDown={(e) => {
              if (e.key === 'Enter') look()
            }}
            warning={draft.siteUrl.trim() !== '' && !hasLink && !looking ? 'A link looks like yoursite.com.' : undefined}
          />
          <div aria-live="polite">
            {looking && (
              <p className="mt-sm flex items-center gap-sm text-[0.9375rem] text-navy-body">
                <Spinner className="size-5" />
                Looking at your site. This takes about 20 seconds.
              </p>
            )}
            {!looking && looked && (
              <p className="mt-sm text-[0.9375rem] text-navy-body">Got what it needs from your site.</p>
            )}
          </div>
          {linkError && (
            <p className="mt-sm text-[0.8125rem] font-semibold text-error" role="alert">
              {linkError}
            </p>
          )}
        </div>

        <ProjectFolder
          aiName={aiName}
          project={draft.project}
          onPick={(project) => onChange((d) => ({ ...d, project, brandName: d.brandName || nameFromFolder(project.name) }))}
          onClear={() => onChange((d) => ({ ...d, project: undefined }))}
        />

        <FileDrop
          label="Your files"
          hint="Screenshots, screen recordings and your logo, all in here."
          accept="image/*,video/*"
          multiple
          files={[...draft.photos, ...draft.recordings, ...draft.logo]}
          onFiles={(files) => onChange((d) => ({ ...d, ...sortFiles(files, [...d.photos, ...d.recordings, ...d.logo], d.logo[0]) }))}
        />

        <TextField
          label="Brand name"
          placeholder="e.g. Wrenn"
          maxLength={MAX_SHORT_TEXT}
          value={draft.brandName}
          onChange={(e) => {
            const brandName = e.target.value
            // An empty box is open for a suggestion again
            onChange((d) => ({ ...d, brandName, own: { ...d.own, brandName: brandName.trim() ? brandName : undefined } }))
          }}
        />

        {hasAnything && (
          <details className="group rounded-lg border-2 border-line bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-md rounded-lg p-lg [&::-webkit-details-marker]:hidden">
              <span>
                <span className="block text-[0.9375rem] font-semibold text-navy">Wrenn's pick for you</span>
                <span className="mt-xs block font-display text-2xl leading-tight text-navy" aria-live="polite">
                  {[
                    templates.find((t) => t.id === draft.templateId)?.name,
                    getSize(draft.size).name,
                    lengths.find((l) => l.id === draft.length)?.name,
                    vibes.find((v) => v.id === draft.vibe)?.name
                  ].join(', ')}
                </span>
              </span>
              <span className="shrink-0 text-[0.9375rem] font-semibold text-navy underline underline-offset-4">
                <span className="group-open:hidden">Change</span>
                <span className="hidden group-open:inline">Close</span>
              </span>
            </summary>
            <div className="flex flex-col gap-xl border-t-2 border-line p-lg">
              <ChoiceGroup
                legend="Template"
                name="quick-template"
                columns="grid-cols-2"
                value={draft.templateId}
                onChange={(templateId) => change({ templateId })}
                options={quickTemplates.map((t) => ({ id: t.id, name: t.name, hint: t.description }))}
              />
              <SizePicker value={draft.size} onChange={(size) => change({ size })} />
              <ChoiceGroup
                legend="Length"
                name="quick-length"
                value={draft.length}
                onChange={(length) => change({ length })}
                options={lengths.filter((l) => rulesFor(draft.templateId).lengths.includes(l.id))}
              />
              <ChoiceGroup legend="Vibe" name="quick-vibe" columns="grid-cols-2" value={draft.vibe} onChange={(vibe) => change({ vibe })} options={vibes} />
              {/* Not while Wrenn looks at the site: what it finds would not go along */}
              <Button
                variant="ghost"
                className="self-start aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
                aria-disabled={looking || starting || undefined}
                onClick={() => {
                  if (!looking && !starting) onMoreOptions()
                }}
              >
                Music, voice and more
              </Button>
            </div>
          </details>
        )}
      </div>

      {error && (
        <p className="mt-xl rounded-sm border-2 border-red bg-card px-md py-sm font-semibold text-navy" role="alert">
          {error}
        </p>
      )}

      <div className="mt-xl flex items-center justify-end gap-md">
        <p aria-live="polite" className="text-[0.9375rem] text-navy-body">
          {missing}
        </p>
        {/* aria-disabled while it waits or starts, so the keyboard focus stays here */}
        <Button onClick={go} disabled={!ready} aria-disabled={goAfter || starting || undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-40">
          {goAfter ? 'Looking at your site...' : starting ? 'Starting...' : 'Make my video'}
        </Button>
      </div>
    </div>
  )
}

// Are most of the user's own pictures wider than tall? (Not the ones from their site: those are both.)
function useWide(photos: File[]): boolean {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    let alive = true
    const own = photos.filter((file) => !isGrabbed(file))
    void Promise.all(
      own.map(async (file) => {
        try {
          const picture = await createImageBitmap(file)
          const isWide = picture.width > picture.height * 1.1
          picture.close()
          return isWide
        } catch {
          return false
        }
      })
    ).then((all) => {
      if (alive) setWide(all.filter(Boolean).length * 2 > all.length)
    })
    return () => {
      alive = false
    }
  }, [photos])
  return wide
}
