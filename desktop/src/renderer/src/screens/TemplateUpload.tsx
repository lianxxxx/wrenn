import { useState } from 'react'
import { Button } from '../components/Button'
import { StoppedNote } from '../components/CancelButton'
import { FileDrop } from '../components/FileDrop'
import { ScreenTitle } from '../components/ScreenTitle'
import { SiteGrabber } from '../components/SiteGrabber'
import { ProjectFolder } from '../components/ProjectFolder'
import { ReleaseReader } from '../components/ReleaseReader'
import { SubtitleOptions } from '../components/SubtitleOptions'
import { TextArea } from '../components/TextArea'
import { TextField } from '../components/TextField'
import { Toggle } from '../components/Toggle'
import {
  countDraftFiles,
  looksLikeSite,
  songTypes,
  type GrabbedFile,
  type ReleaseInfo,
  type SiteGrab,
  type TemplateDraft
} from '../data'
import { MAX_ABOUT, MAX_EXTRA, MAX_JOB_FILES, MAX_SHORT_TEXT } from '../../../shared/limits'
import { brandColorOf } from '../../../shared/subtitles'
import { rulesFor } from '../../../shared/templates'

type Props = {
  draft: TemplateDraft
  // Who gets the files, for the project folder's note
  aiName: string
  onChange: (changes: Partial<TemplateDraft>) => void
  // "Grab from my site" finished: add its files, colors and fonts to the draft
  onSiteGrabbed: (grab: SiteGrab) => void
  // "Record a demo" finished: add the video to the recordings
  onDemoRecorded: (demo: GrabbedFile) => void
  // "Read release" finished: add the version and changes to the draft
  onReleaseRead: (release: ReleaseInfo) => void
  onBack: () => void
  onGenerate: () => void
  // True while Wrenn is setting up the job (before the Generating screen)
  starting: boolean
  // True while "Make my video" first grabs screenshots from the user's site
  grabbing?: boolean
  // Why the job couldn't start, in plain words. Empty when all is fine.
  error: string
  // True right after the user stopped a video
  stopped?: boolean
}

// Step 3 of the template path: your files and a few words.
export function TemplateUpload({ draft, aiName, onChange, onSiteGrabbed, onDemoRecorded, onReleaseRead, onBack, onGenerate, starting, grabbing = false, error, stopped = false }: Props) {
  // What this template needs: screenshots, a logo, or the user's own words
  const { needs } = rulesFor(draft.templateId)
  // Read once when the screen opens. It never changes after, so clearing the box doesn't snap it shut.
  const [advancedOpen] = useState(() => draft.extra.trim() !== '')
  const hasName = draft.brandName.trim() !== ''
  // A website link is enough on its own: Wrenn grabs the screenshots from it
  const hasLink = looksLikeSite(draft.siteUrl)
  const hasMain =
    needs === 'screens'
      ? draft.photos.length > 0 || draft.recordings.length > 0 || hasLink || draft.project !== undefined
      : needs === 'logo'
        ? draft.logo.length > 0
        : needs === 'talk'
          ? draft.talkFile.length > 0
          : draft.about.trim() !== ''
  const fileCount = countDraftFiles(draft)
  const tooMany = fileCount > MAX_JOB_FILES
  const ready = hasMain && hasName && !tooMany
  // Says exactly what's missing. For "screens", a logo or font alone doesn't count.
  const mainMissing =
    needs === 'screens'
      ? 'your website link, a project folder, a screenshot or a recording'
      : needs === 'logo'
        ? 'your logo'
        : needs === 'talk'
          ? 'your talk'
          : 'your words'
  const missing = !hasName && !hasMain
    ? `Add your brand name and ${mainMissing}.`
    : !hasName
      ? 'Add your brand name.'
      : !hasMain
        ? `Add ${mainMissing}.`
        : `You have ${fileCount} files. Remove some: ${MAX_JOB_FILES} is the most.`
  const sub =
    needs === 'screens'
      ? 'Screenshots and short screen recordings work best.'
      : needs === 'logo'
        ? 'Your logo is the star here.'
        : needs === 'talk'
          ? 'Add a video of you talking, or just your voice. Wrenn writes down what you say.'
          : 'Type what the video should say. Wrenn makes the words move.'

  return (
    // One column, top to bottom: forms are easier to follow with one field at a time
    <div className="mx-auto w-full max-w-[640px]">
      <ScreenTitle
        title="Add your stuff"
        sub={sub}
        step="Step 3 of 3"
        onBack={onBack}
      />

      {stopped && <StoppedNote />}

      <div className="flex flex-col gap-xl">
        <TextField
          label="Brand name"
          placeholder="e.g. Wrenn"
          maxLength={MAX_SHORT_TEXT}
          value={draft.brandName}
          onChange={(e) => onChange({ brandName: e.target.value })}
        />
        {needs === 'talk' && (
          <>
            <FileDrop
              label="Your talk"
              hint="A video of you talking, or a voice recording. One file."
              accept={`video/*,${songTypes}`}
              typeHint="an MP4 or MOV video, or an MP3, WAV or M4A recording"
              files={draft.talkFile}
              onFiles={(talkFile) => onChange({ talkFile })}
            />
            <section className="flex flex-col gap-sm" aria-labelledby="talk-subtitles-title">
              <h2 id="talk-subtitles-title" className="text-[0.9375rem] font-semibold text-navy">
                Subtitles
              </h2>
              <SubtitleOptions
                alwaysOn
                value={draft.subtitles}
                onChange={(subtitles) => onChange({ subtitles })}
                brandColor={brandColorOf(draft.site?.colors)}
              />
            </section>
            <Toggle
              label="Add a little motion"
              hint="Small zooms and a key word popping up now and then."
              checked={draft.motion}
              onChange={(motion) => onChange({ motion })}
            />
          </>
        )}
        {needs === 'words' ? (
          <TextArea
            label="Your words"
            hint="A few short lines. Wrenn keeps your words and makes them move."
            placeholder="e.g. Stop guessing. Start tracking. Every peso, every day."
            maxLength={MAX_ABOUT}
            value={draft.about}
            onChange={(e) => onChange({ about: e.target.value })}
          />
        ) : (
          <TextArea
            label="What does it do? (optional)"
            hint="One or two sentences. Helps Wrenn show the right things."
            placeholder="e.g. Turns your app screenshots into short videos for social media."
            maxLength={MAX_ABOUT}
            value={draft.about}
            onChange={(e) => onChange({ about: e.target.value })}
          />
        )}
        <SiteGrabber
          url={draft.siteUrl}
          onUrl={(siteUrl) => onChange({ siteUrl })}
          site={draft.site}
          withPhotos={needs === 'screens'}
          onGrabbed={onSiteGrabbed}
          onClearSite={() => onChange({ site: undefined })}
          onDemo={needs === 'screens' ? onDemoRecorded : undefined}
        />
        <ProjectFolder
          aiName={aiName}
          project={draft.project}
          onPick={(project) => onChange({ project })}
          onClear={() => onChange({ project: undefined })}
        />
        <ReleaseReader
          url={draft.releaseUrl}
          onUrl={(releaseUrl) => onChange({ releaseUrl })}
          release={draft.release}
          onRelease={onReleaseRead}
          onClear={() => onChange({ release: undefined })}
        />
        {needs === 'logo' && (
          <FileDrop
            label="Logo"
            hint="A PNG with a see-through background, or an SVG, looks best."
            accept="image/*"
            files={draft.logo}
            onFiles={(logo) => onChange({ logo })}
          />
        )}
        {needs === 'talk' && (
          <FileDrop
            label="Screenshots (optional)"
            hint="Shown while you talk about them. Handy when you add just your voice."
            accept="image/*"
            multiple
            files={draft.photos}
            onFiles={(photos) => onChange({ photos })}
          />
        )}
        {needs === 'screens' && (
          <>
            <FileDrop
              label={hasLink || draft.project ? 'Photos and screenshots (optional)' : 'Photos and screenshots'}
              hint={hasLink ? 'Wrenn takes screenshots of your website. Add your own too if you like.' : undefined}
              accept="image/*"
              multiple
              files={draft.photos}
              onFiles={(photos) => onChange({ photos })}
            />
            <FileDrop
              label="Screen recordings (optional)"
              accept="video/*"
              multiple
              files={draft.recordings}
              onFiles={(recordings) => onChange({ recordings })}
            />
          </>
        )}
        {needs !== 'logo' && (
          <FileDrop
            label="Logo (optional)"
            hint="A PNG with a see-through background looks best."
            accept="image/*"
            files={draft.logo}
            onFiles={(logo) => onChange({ logo })}
          />
        )}
        <FileDrop
          label="Fonts (optional)"
          hint="Your brand's font files. Skip this and Wrenn picks a font for you."
          accept=".woff2,.woff,.ttf,.otf"
          multiple
          files={draft.fonts}
          onFiles={(fonts) => onChange({ fonts })}
          typeHint="a WOFF2, WOFF, TTF or OTF font"
        />
        <TextField
          label="Ending text (optional)"
          hint="The last words people see, like Download it free."
          placeholder="e.g. Download it free"
          maxLength={MAX_SHORT_TEXT}
          value={draft.cta}
          onChange={(e) => onChange({ cta: e.target.value })}
        />

        {/* Closed to start with, so most people never see a prompt box ("No prompts. Just render.").
            It opens by itself when there's already text in it, so nothing is hidden by surprise. */}
        <details className="group" open={advancedOpen}>
          <summary className="flex w-fit cursor-pointer list-none items-center gap-xs rounded-sm py-xs pr-sm text-[0.9375rem] font-semibold text-navy hover:underline [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 24 24" className="size-5 group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-(--ease-out-strong)" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 6l6 6-6 6" />
            </svg>
            Advanced
          </summary>
          <TextArea
            className="mt-md"
            label="Extra instructions for the video (optional)"
            hint="Anything Wrenn should keep in mind, like a mood, a color or a screen to show first."
            placeholder="e.g. Start with the dashboard screen and keep it calm."
            maxLength={MAX_EXTRA}
            value={draft.extra}
            onChange={(e) => onChange({ extra: e.target.value })}
          />
        </details>
      </div>

      {error && (
        <p className="mt-xl rounded-sm border-2 border-red bg-card px-md py-sm font-semibold text-navy" role="alert">
          {error}
        </p>
      )}

      <div className="mt-xl flex items-center justify-end gap-md">
        {!ready && (
          <p className="text-[0.9375rem] text-navy-body">{missing}</p>
        )}
        <Button onClick={onGenerate} disabled={!ready || starting}>
          {grabbing ? 'Getting screenshots from your site...' : starting ? 'Starting...' : 'Make my video'}
        </Button>
      </div>
    </div>
  )
}
