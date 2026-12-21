// Post caption: what the AI writes in caption.json, next to the video.
// Plain values only, so the screens and the main process can both import this file.

export type CaptionPlatform = 'tiktok' | 'instagram' | 'x'

export type PlatformCaption = {
  caption: string
  // Like "#budget", at most 5
  hashtags: string[]
  // A first comment to post under the video (a link, a question). Can be empty.
  firstComment: string
}

export type PostCaption = Partial<Record<CaptionPlatform, PlatformCaption>>

export const CAPTION_PLATFORMS: { id: CaptionPlatform; name: string }[] = [
  { id: 'tiktok', name: 'TikTok' },
  { id: 'instagram', name: 'Instagram' },
  { id: 'x', name: 'X' }
]

// The caption with its hashtags under it, ready to paste
export function captionText(post: PlatformCaption): string {
  const tags = post.hashtags.join(' ')
  return tags ? `${post.caption}\n\n${tags}` : post.caption
}
