import { useEffect, useRef, useState } from 'react'
import { fitLength, nameFromFolder, nameFromLink, suggest } from '../../../shared/suggest'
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
import { cleanError, countDraftFiles, getSize, isGrabbed, lengths, looksLikeSite, templates, vibes, type SiteGrab, type TemplateDraft } from '../data'

type Props = {
  draft: TemplateDraft
  aiName: string
  onChange: (changes: Partial<TemplateDraft>) => void
  onSiteGrabbed: (grab: SiteGrab) => void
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
export function QuickStart({ draft, aiName, onChange, onSiteGrabbed, onBack, onMoreOptions, onGenerate, starting, error, stopped = false }: Props) {
  const [looking, setLooking] = useState(false)
  const [linkError, setLinkError] = useState('')
  // The link Wrenn looked at last, so leaving the box twice doesn't look twice
  const lookedAt = useRef(draft.site?.url ? draft.siteUrl.trim() : '')
  // "Make my video" was clicked while Wrenn still looks at the site: start right after
  const [goAfter, setGoAfter] = useState(false)
  const wide = useWide(draft.photos)

  const { needs } = rulesFor(draft.templateId)
  const hasLink = looksLikeSite(draft.siteUrl)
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
  const mine = draft.ownPicks
  const templateId = mine.includes('templateId') ? draft.templateId : pick.templateId
  const size = mine.includes('size') ? draft.size : pick.size
  const length = fitLength(templateId, mine.includes('length') ? draft.length : pick.length)
  const vibe = mine.includes('vibe') ? draft.vibe : pick.vibe
  // The draft has the newest pick
  const settled = !hasAnything || (draft.templateId === templateId && draft.size === size && draft.length === length && draft.vibe === vibe)
  useEffect(() => {
    if (!settled) onChange({ templateId, size, length, vibe })
    // onChange is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, templateId, size, length, vibe])

  const change = (changes: Partial<Pick<TemplateDraft, 'templateId' | 'size' | 'length' | 'vibe'>>): void =>
    onChange({ ...changes, ownPicks: [...new Set([...mine, ...(Object.keys(changes) as TemplateDraft['ownPicks'])])] })

  // A name for them, until they type their own
  const suggestName = (found: string): Partial<TemplateDraft> => (name === '' && found ? { brandName: found } : {})

  async function look(): Promise<void> {
    const link = draft.siteUrl.trim()
    if (looking || !hasLink || link === lookedAt.current) return
    lookedAt.current = link
    setLooking(true)
    setLinkError('')
    onChange(suggestName(nameFromLink(link)))
    try {
      onSiteGrabbed(await window.api.grabSite(link))
    } catch (e) {
      lookedAt.current = ''
      setGoAfter(false)
      setLinkError(cleanError(e))
    } finally {
      setLooking(false)
    }
  }

  useEffect(() => {
    // The colors of the site can change the pick: start with the new one
    if (!goAfter || looking || !settled) return
    setGoAfter(false)
    if (ready) onGenerate()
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
            onChange={(e) => onChange({ siteUrl: e.target.value })}
            onBlur={() => void look()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void look()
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
            {!looking && draft.site && (
              <p className="mt-sm text-[0.9375rem] text-navy-body">Got your screenshots and colors.</p>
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
          onPick={(project) => onChange({ project, ...suggestName(nameFromFolder(project.name)) })}
          onClear={() => onChange({ project: undefined })}
        />

        <FileDrop
          label="Your files"
          hint="Screenshots, screen recordings and your logo, all in here."
          accept="image/*,video/*"
          multiple
          files={[...draft.photos, ...draft.recordings, ...draft.logo]}
          onFiles={(files) => onChange(sortFiles(files))}
        />

        <TextField
          label="Brand name"
          placeholder="e.g. Wrenn"
          maxLength={MAX_SHORT_TEXT}
          value={draft.brandName}
          onChange={(e) => onChange({ brandName: e.target.value })}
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
              <Button variant="ghost" className="self-start" onClick={onMoreOptions}>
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
        <Button onClick={() => (looking ? setGoAfter(true) : onGenerate())} disabled={!ready || starting || goAfter}>
          {goAfter ? 'Looking at your site...' : starting ? 'Starting...' : 'Make my video'}
        </Button>
      </div>
    </div>
  )
}

// One box for everything: a video is a recording, a picture with "logo" in its name is the logo
function sortFiles(files: File[]): Pick<TemplateDraft, 'photos' | 'recordings' | 'logo'> {
  const recordings = files.filter((file) => /\.(mp4|mov|webm)$/i.test(file.name))
  const pictures = files.filter((file) => !recordings.includes(file))
  // Only one logo fits. The newest wins, the rest stay pictures.
  const logo = pictures.filter((file) => /logo/i.test(file.name) || (/\.svg$/i.test(file.name) && !isGrabbed(file))).slice(-1)
  return { recordings, logo, photos: pictures.filter((file) => !logo.includes(file)) }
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
