import { Component, type ReactNode } from 'react'
import { Button } from './Button'

type Props = { children: ReactNode }

// Catches a screen that breaks while it draws, so the user gets a plain message instead of an
// empty window. App puts one around each screen (the sidebar keeps working), and main.tsx puts
// one around the whole app. React only offers this as a class.
export class ErrorBoundary extends Component<Props, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true }
  }

  render(): ReactNode {
    if (!this.state.broken) return this.props.children
    return (
      <div role="alert" className="mx-auto w-full max-w-[576px] py-2xl text-center">
        <h1 className="font-display text-[3rem] leading-[1.05] text-navy">Something went wrong</h1>
        <p className="mt-sm text-[1.1875rem] leading-[1.55] text-navy-body">
          This page stopped working. Your finished videos and your saved edit are safe. Reload Wrenn to keep going.
        </p>
        <div className="mt-xl">
          <Button onClick={() => window.location.reload()}>Reload Wrenn</Button>
        </div>
      </div>
    )
  }
}
