import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { strings } from '../i18n/strings'
import { PlaceholderScreen } from './PlaceholderScreen'

export function GarageScreen() {
  const navigate = useNavigate()
  const t = strings.screens.garage

  return (
    <PlaceholderScreen title={t.title} eyebrow={t.eyebrow} body={t.body}>
      {/* Placeholder sign-out: real accounts arrive in M1. Replace so Back doesn't undo it. */}
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => void navigate(paths.signIn, { replace: true })}
      >
        <Icon name="logout" />
        {t.signOut}
      </button>
    </PlaceholderScreen>
  )
}
