// Post caption: the AI writes caption.json in the job folder, in the same run that builds the
// video. This file checks it: plain text only, cut to each app's limit, at most 5 hashtags.
// A missing or broken caption never stops the video: it's just not shown.
// No Electron in here, so the tests can run it without an app window.

import { readFile } from 'fs/promises'
import { join } from 'path'

import { CAPTION_PLATFORMS, type PlatformCaption, type PostCaption } from '../shared/caption'
import { cutText } from '../shared/text'
import { parseAiJson } from './aiJson'

// How long a post caption can be in each app. On X the hashtags count too.
export const CAPTION_LIMITS = { tiktok: 2200, instagram: 2200, x: 280 } as const
const MAX_HASHTAGS = 5
const MAX_HASHTAG_CHARS = 40
const MAX_COMMENT_CHARS = 500

// The section every job's CLAUDE.md gets (and AGENTS.md, copied from it)
export const CAPTION_SECTION = `

## Post caption (caption.json)

Before you write \`done.json\`, also write \`caption.json\` in this folder (next to \`brief.json\`). It's the text the user posts with the video. Use their brand name and their own words from \`brief.json\`, and only say what the video shows: no made-up numbers, prices, awards or promises.

\`\`\`json
{
  "tiktok": { "caption": "...", "hashtags": ["#..."], "firstComment": "..." },
  "instagram": { "caption": "...", "hashtags": ["#..."], "firstComment": "..." },
  "x": { "caption": "...", "hashtags": ["#..."], "firstComment": "..." }
}
\`\`\`

- **caption:** one to three short lines in the user's language, with a hook first. TikTok and Instagram: up to about 300 characters. X: up to 200 characters.
- **hashtags:** 2 to 5 for each app, specific to the product, no spaces.
- **firstComment:** a short comment the user posts first under the video: the call to action from \`brief.json\` (\`endingText\`) or a question for viewers.
- Plain text only: no Markdown, no HTML. Same rules as the video: nothing about other tools or files.
`

// Text the AI wrote: no control characters (but keep new lines), trimmed, cut to a length
function plainText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const text = value
    .replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim()
  return cutText(text, max).trim()
}

// "#Budget", "money tips" -> "#Budget", "#moneytips". Letters, numbers and _ only.
function cleanHashtags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const tags: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const word = item.replace(/[^\p{L}\p{N}_]/gu, '')
    if (!word || word.length > MAX_HASHTAG_CHARS) continue
    if (seen.has(word.toLowerCase())) continue
    seen.add(word.toLowerCase())
    tags.push(`#${word}`)
    if (tags.length === MAX_HASHTAGS) break
  }
  return tags
}

function cleanPlatform(value: unknown, limit: number, sharedLimit: boolean): PlatformCaption | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const hashtags = cleanHashtags(raw.hashtags)
  // On X the hashtags go in the same post, so the caption gets what's left
  const room = sharedLimit && hashtags.length ? limit - hashtags.join(' ').length - 2 : limit
  const caption = plainText(raw.caption, room)
  if (!caption) return null
  return { caption, hashtags, firstComment: plainText(raw.firstComment, Math.min(MAX_COMMENT_CHARS, limit)) }
}

// The checked caption, or null when there's nothing usable
export function cleanCaption(input: unknown): PostCaption | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const raw = input as Record<string, unknown>
  const result: PostCaption = {}
  for (const { id } of CAPTION_PLATFORMS) {
    const platform = cleanPlatform(raw[id], CAPTION_LIMITS[id], id === 'x')
    if (platform) result[id] = platform
  }
  return Object.keys(result).length ? result : null
}

// Reads caption.json from a job folder. Missing or broken: undefined, never an error.
export async function readCaption(jobDir: string): Promise<PostCaption | undefined> {
  try {
    return cleanCaption(parseAiJson(await readFile(join(jobDir, 'caption.json')))) ?? undefined
  } catch {
    return undefined
  }
}
