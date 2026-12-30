import { KinInviteCard } from './KinInviteCard'
import '../../screens/KinScreen.css'

/** "Invite a friend" in the bottom sheet, from Friends and from Home's next steps. */
export function InviteSheet() {
  return (
    <div className="wrap kin-sheet">
      <KinInviteCard inSheet />
    </div>
  )
}
