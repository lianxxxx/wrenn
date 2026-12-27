import { useEffect, useRef, type RefObject } from 'react'

// True while the screen is open, false once it closed. For slow work (reading, recording, the AI
// voice): an answer that comes back after the screen closed must not touch the edit.
export function useOpen(): RefObject<boolean> {
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  return open
}
