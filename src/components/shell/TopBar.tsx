import { SosButton } from '../sos/SosButton'
import './TopBar.css'

/**
 * The slim bar under the phone's status bar, the same on every screen (Sign in too):
 * the SOS pill in the top-right corner. The left side is free for later.
 */
export function TopBar() {
  return (
    <header className="topbar">
      <SosButton />
    </header>
  )
}
