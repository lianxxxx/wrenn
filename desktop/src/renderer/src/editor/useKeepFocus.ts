import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react'

// When the thing in use disappears (a deleted clip or text), the browser throws keyboard focus back
// to the top of the page. This moves it to "home" instead, a part nearby that stays.
// Spread what it returns on the box around the things that can disappear.
export function useKeepFocus(home: RefObject<HTMLElement | null>) {
  const focused = useRef<Element | null>(null)
  // After every change to the screen: is the focused thing still there?
  useLayoutEffect(() => {
    if (!focused.current || focused.current.isConnected) return
    focused.current = null
    if (document.activeElement === document.body) home.current?.focus({ preventScroll: true })
  })
  return {
    onFocus: (e: FocusEvent) => {
      focused.current = e.target
    },
    onBlur: () => {
      focused.current = null
    }
  }
}
