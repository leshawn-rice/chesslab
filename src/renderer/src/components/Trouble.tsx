import { Component, type ReactNode } from 'react'
import { Empty } from './ui'

/** Shows an error in place of a screen that failed to draw, and keeps the menu usable. */
export class Trouble extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null }
  static getDerivedStateFromError(e: unknown) { return { message: e instanceof Error ? e.message : String(e) } }
  render() {
    if (this.state.message === null) return this.props.children
    return (
      <div className="page"><Empty title="This screen ran into a problem">
        <p role="alert">Your games and progress are safe. Try again, or pick another screen from the menu.</p>
        <p className="small faint">{this.state.message}</p>
        <button className="btn primary" onClick={() => this.setState({ message: null })}>Try again</button>
      </Empty></div>
    )
  }
}
