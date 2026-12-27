import { useCallback, useEffect, useState } from 'react'
import type { VideoInfo } from '../data'

// "Your videos", newest first, from the Videos\Wrenn folder.
// showsVideos: true while the list is on screen.
export function useVideos(showsVideos: boolean) {
  const [videos, setVideos] = useState<VideoInfo[]>([])

  const refreshVideos = useCallback(async () => {
    try {
      setVideos(await window.api.listVideos())
    } catch {
      // Keep the old list if the folder can't be read
    }
  }, [])

  // Read the folder again each time the list shows, and when the user comes back to Wrenn:
  // they may have deleted or moved a video in the folder
  useEffect(() => {
    refreshVideos()
    if (!showsVideos) return
    window.addEventListener('focus', refreshVideos)
    return () => window.removeEventListener('focus', refreshVideos)
  }, [showsVideos, refreshVideos])

  return { videos, refreshVideos }
}
