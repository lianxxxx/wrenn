// Post caption: in the same run that builds the video, the AI writes caption.json (a caption,
// hashtags and a first comment for TikTok, Instagram and X). Wrenn checks it, keeps it with
// the video, and the Done screen shows it with Copy buttons.
// First the check on its own (no window), then a whole job with the working fake Claude Code.

import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { cleanCaption, CAPTION_LIMITS } from '../src/main/caption'
import { launchApp, makePicture, makeTempDirs, removeTempDirs, seedSettings } from './helpers'

const GOOD = {
  tiktok: { caption: 'Trackr shows where your money goes.', hashtags: ['#budget', 'money tips', '#Trackr'], firstComment: 'Free on the App Store.' },
  instagram: { caption: 'Meet Trackr.', hashtags: ['#budget'], firstComment: 'Link in bio.' },
  x: { caption: 'Trackr is out.', hashtags: ['#buildinpublic'], firstComment: 'Try it: trackr.app' }
}

test('a good caption.json is kept, hashtags get a # and no spaces', () => {
  const caption = cleanCaption(GOOD)!
  expect(caption.tiktok?.caption).toBe('Trackr shows where your money goes.')
  expect(caption.tiktok?.hashtags).toEqual(['#budget', '#moneytips', '#Trackr'])
  expect(caption.instagram?.firstComment).toBe('Link in bio.')
  expect(caption.x?.hashtags).toEqual(['#buildinpublic'])
})

test('broken or empty files give nothing, a missing platform is just left out', () => {
  for (const bad of [null, undefined, 'text', 42, [], {}, { tiktok: { caption: '   ' } }, { tiktok: 'just a string' }]) {
    expect(cleanCaption(bad), JSON.stringify(bad)).toBeNull()
  }
  const onlyTikTok = cleanCaption({ tiktok: { caption: 'Hi' } })!
  expect(onlyTikTok.tiktok?.caption).toBe('Hi')
  expect(onlyTikTok.tiktok?.hashtags).toEqual([])
  expect(onlyTikTok.instagram).toBeUndefined()
  expect(onlyTikTok.x).toBeUndefined()
})

test('long text is cut to each app limit, at most 5 hashtags, no repeats, no odd characters', () => {
  const long = 'a'.repeat(5000)
  const caption = cleanCaption({
    tiktok: { caption: long, hashtags: ['#one', '#two', '#One', '#three', '#four', '#five', '#six', '#', 'x'.repeat(80)] },
    x: { caption: long, hashtags: ['#ship'], firstComment: long },
    instagram: { caption: 'Line one\u0000\u0007\nLine two', hashtags: 'not a list' }
  })!
  expect(caption.tiktok!.caption.length).toBeLessThanOrEqual(CAPTION_LIMITS.tiktok)
  expect(caption.tiktok!.hashtags).toEqual(['#one', '#two', '#three', '#four', '#five'])
  // On X the caption and its hashtags share 280 characters
  expect(`${caption.x!.caption}\n\n${caption.x!.hashtags.join(' ')}`.length).toBeLessThanOrEqual(CAPTION_LIMITS.x)
  expect(caption.x!.firstComment.length).toBeLessThanOrEqual(CAPTION_LIMITS.x)
  expect(caption.instagram!.caption).toBe('Line one\nLine two')
  expect(caption.instagram!.hashtags).toEqual([])
})

test('a cut never leaves half an emoji, and a tab never glues two words', () => {
  const caption = cleanCaption({ x: { caption: `${'a'.repeat(279)}🎉` }, tiktok: { caption: 'Two\twords' } })!
  expect(caption.x!.caption).toBe('a'.repeat(279))
  expect(caption.tiktok!.caption).toBe('Two words')
})

test('a whole job: the AI is asked for caption.json, and the Done screen copies it', async () => {
  test.setTimeout(150_000)
  const dirs = makeTempDirs()
  seedSettings(dirs, { setupDone: true, lookCheck: false })
  const { app, page } = await launchApp(dirs, { workingClaude: 'review-ok' })
  try {
    await expect(page.getByRole('heading', { name: /What are we/ })).toBeVisible()
    const picture = makePicture(join(dirs.root, 'screenshot.png'))
    const last = await page.evaluate(async (r) => {
      const api = (
        window as unknown as {
          api: {
            startJob: (r: unknown) => Promise<{ jobId: string }>
            onJobEvent: (cb: (e: { stage: string }) => void) => () => void
          }
        }
      ).api
      const ended = new Promise<string>((resolve) => {
        const stop = api.onJobEvent((e) => {
          if (e.stage === 'done' || e.stage === 'failed') {
            stop()
            resolve(e.stage)
          }
        })
      })
      await api.startJob(r)
      return ended
    }, {
      templateId: 'feature-walkthrough',
      size: 'reels',
      length: '15',
      vibe: 'playful',
      brandName: 'Caption Test',
      endingText: '',
      files: [{ path: picture, role: 'photo' }],
      music: 'none'
    })
    expect(last).toBe('done')

    // The job's prompt asked for it, in both CLAUDE.md and AGENTS.md (Codex)
    const jobs = join(dirs.userData, 'jobs')
    const job = join(jobs, readdirSync(jobs)[0])
    expect(readFileSync(join(job, 'CLAUDE.md'), 'utf8')).toContain('## Post caption (caption.json)')
    expect(readFileSync(join(job, 'AGENTS.md'), 'utf8')).toContain('## Post caption (caption.json)')

    // Kept with the video, so it's there when opened again from Your videos.
    // (The job was started through the bridge, so the screen reloads to see the new video.)
    await page.reload()
    await page.getByRole('button', { name: 'Your videos' }).first().click()
    await page.getByRole('button', { name: /Caption Test/ }).first().click()
    const captions = page.getByRole('region', { name: 'Post captions' })
    await expect(captions).toContainText('Made with Wrenn.')
    await captions.getByRole('button', { name: 'Copy TikTok caption' }).click()
    await expect(captions.getByRole('button', { name: 'Copied TikTok caption' })).toBeVisible()
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
    expect(copied).toBe('Made with Wrenn.\n\n#wrenn #madewithwrenn')
    await captions.getByRole('radio', { name: 'X' }).check({ force: true })
    await expect(captions).toContainText('Out now.')
  } finally {
    await app.close()
    removeTempDirs(dirs)
  }
})
