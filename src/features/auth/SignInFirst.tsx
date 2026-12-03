import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import './SignInFirst.css'

/** A screen that needs an account, opened by a guest: why, and the way to Sign in. */
export function SignInFirst({ text }: { text: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <div className="card signin-first">
      <p className="signin-first__text">{text}</p>
      <button type="button" className="btn btn-primary" onClick={() => void navigate(paths.signIn)}>
        {t('auth.account.signIn')}
      </button>
    </div>
  )
}
