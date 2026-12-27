// The talk and the voiceover: writing down what is said, and burning it in as subtitles.

import { readFile, rename, rm, writeFile } from 'fs/promises'
import { basename, join } from 'path'

import { videoDuration } from '../audio/mix'
import { DEFAULT_SUBTITLES, type SubtitleSettings } from '../../shared/subtitles'
import { SIZE_PX } from '../edit/filters'
import { burnSubtitles, ensureModel, MODEL_MB, modelReady, transcribe, writeSubtitleFile } from '../subtitles'
import { lineRulesFor, subtitleBand, writeAss } from '../subtitles/ass'
import { buildLines } from '../subtitles/lines'

import { type RunningJob, send } from './job'
import type { CheckedRequest } from './request'

// The speech model (first time only), then every word of the talk. Writes transcript.json
// (the words and the exact subtitle lines, so the AI's cuts follow the speech) and adds the
// talk, the subtitle band and "motion" to brief.json. Sets the video length to the talk's.
export async function listenToTalk(job: RunningJob, request: CheckedRequest): Promise<void> {
  const talk = job.talk!
  const signal = job.abort.signal
  if (!(await modelReady())) {
    const getting = `Getting the speech model ready, one time only, about ${MODEL_MB} MB`
    send(job, { stage: 'listening', message: getting })
    let lastPercent = -1
    await ensureModel((part) => {
      const percent = Math.floor(part * 100)
      if (percent === lastPercent) return
      lastPercent = percent
      send(job, { stage: 'listening', message: `${getting} (${percent}%)` })
    }, signal)
  }
  send(job, { stage: 'listening', message: 'Writing down what you say' })
  const heard = await transcribe(talk.file, signal)
  if (signal.aborted) throw new Error('Cancelled')

  // As long as the talk (a little air after the last word), never longer than the file or the
  // length the user picked
  const lastWord = heard.words.length ? heard.words[heard.words.length - 1].end : 0
  const seconds = Math.max(1, Math.floor(Math.min(Number(request.length), heard.duration, lastWord + 1.5) * 10) / 10)
  const words = heard.words.filter((w) => w.start < seconds - 0.2).map((w) => ({ ...w, end: Math.min(w.end, seconds) }))
  if (words.length === 0) throw new Error("Wrenn couldn't hear any talk in your file. Try another video or recording.")
  const { width: w, height: h } = SIZE_PX[job.size]
  const lines = buildLines(words, lineRulesFor(w, h)).map((l) => ({ ...l, end: Math.min(l.end, seconds) }))
  talk.lines = lines
  job.duration = seconds

  const round = (n: number): number => Math.round(n * 100) / 100
  const transcript = {
    language: heard.language,
    seconds,
    lines: lines.map((l) => ({ text: l.text, start: round(l.start), end: round(l.end) })),
    words: words.map((w) => ({ text: w.text, start: round(w.start), end: round(w.end) }))
  }
  await writeFile(join(job.dir, 'transcript.json'), JSON.stringify(transcript, null, 2) + '\n', 'utf8')

  const { width, height } = SIZE_PX[job.size]
  const brief = JSON.parse(await readFile(join(job.dir, 'brief.json'), 'utf8')) as Record<string, unknown>
  brief.talk = { kind: talk.kind, ...(talk.kind === 'video' ? { file: `assets/${basename(talk.file)}` } : {}), seconds }
  brief.subtitles = { position: talk.subtitles.position, band: subtitleBand(width, height, talk.subtitles.position) }
  brief.motion = request.motion === true
  await writeFile(join(job.dir, 'brief.json'), JSON.stringify(brief, null, 2) + '\n', 'utf8')
}

// Burns the talk's subtitles into the rendered video (in place). The video is never lost over
// it: if it fails, the note says so and the video stays as it was. Throws only on cancel.
export async function addTalkSubtitles(job: RunningJob, videoFile: string): Promise<string | undefined> {
  const talk = job.talk
  if (!talk?.lines?.length) return undefined
  send(job, { stage: 'adding-subtitles', message: 'Adding the subtitles' })
  const assFile = join(job.dir, 'subtitles.ass')
  const burned = join(job.dir, 'video-subtitles.mp4')
  try {
    const { width, height } = SIZE_PX[job.size]
    // The lines were made once, when the talk was written down (the AI timed its cuts to them)
    await writeFile(assFile, writeAss(talk.lines, { ...talk.subtitles, width, height }), 'utf8')
    await burnSubtitles({ input: videoFile, output: burned, assFile, signal: job.abort.signal })
    await rm(videoFile, { force: true })
    await rename(burned, videoFile)
    return undefined
  } catch (error) {
    if (job.abort.signal.aborted) throw error
    console.error(`Subtitles failed for job ${job.id}, keeping the video without them:`, error)
    await rm(burned, { force: true }).catch(() => undefined)
    return "Wrenn couldn't add the subtitles this time."
  }
}

// Subtitles of a voiceover (own or AI) on any template: how they look, and the note for the AI
export const VOICE_SUBTITLES: SubtitleSettings = { ...DEFAULT_SUBTITLES, on: true }

export const VOICE_SUBTITLES_SECTION = `

## Subtitles of the voiceover

Wrenn writes down the voiceover and burns it in as subtitles after the render. \`brief.json\` has \`subtitles.band\`: \`{ top, bottom }\` in pixels from the top of the frame. Keep that band free in every shot: no text, no logo, no key part of a screenshot in it.
`

// Writes down the voiceover and burns it in as subtitles (in place). The speech model comes
// first, the first time only. The video is never lost over subtitles: if anything goes wrong it
// keeps none and the note says so. Throws only on cancel.
export async function addVoiceSubtitles(job: RunningJob, videoFile: string, voiceFile: string): Promise<string | undefined> {
  const signal = job.abort.signal
  const assFile = join(job.dir, 'voice-subtitles.ass')
  const burned = join(job.dir, 'video-voice-subtitles.mp4')
  try {
    if (!(await modelReady())) {
      const getting = `Getting the speech model ready, one time only, about ${MODEL_MB} MB`
      send(job, { stage: 'adding-subtitles', message: getting })
      let lastPercent = -1
      await ensureModel((part) => {
        const percent = Math.floor(part * 100)
        if (percent === lastPercent) return
        lastPercent = percent
        send(job, { stage: 'adding-subtitles', message: `${getting} (${percent}%)` })
      }, signal)
    }
    send(job, { stage: 'adding-subtitles', message: 'Adding the subtitles' })
    const heard = await transcribe(voiceFile, signal)
    // Only what's heard before the video ends (the mix cuts the voice there too)
    const length = (await videoDuration(videoFile)) ?? job.duration
    const words = heard.words.filter((w) => w.start < length - 0.2).map((w) => ({ ...w, end: Math.min(w.end, length) }))
    const lines = await writeSubtitleFile(assFile, words, { ...VOICE_SUBTITLES, ...SIZE_PX[job.size] })
    if (lines === 0) return "Wrenn didn't hear any words in the voiceover, so there are no subtitles."
    await burnSubtitles({ input: videoFile, output: burned, assFile, signal })
    await rm(videoFile, { force: true })
    await rename(burned, videoFile)
    return undefined
  } catch (error) {
    if (signal.aborted) throw error
    console.error(`Voice subtitles failed for job ${job.id}, keeping the video without them:`, error)
    await rm(burned, { force: true }).catch(() => undefined)
    return "Wrenn couldn't add the subtitles this time."
  }
}
