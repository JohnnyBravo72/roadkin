import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { strings } from '../i18n/strings'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './SignInScreen.css'

/** Sign in placeholder (prototype #login, without the background video). Accounts arrive in M1. */
export function SignInScreen() {
  const navigate = useNavigate()
  const t = strings.screens.signIn
  useDocumentTitle(t.title)

  return (
    <div className="wrap signin">
      <p className="signin__brand">
        {strings.app.brandRoad}
        <span>{strings.app.brandKin}</span>
      </p>
      <div className="signin__hero">
        <span className="eyebrow signin__eyebrow">{t.eyebrow}</span>
        <h1 className="h-xl">
          {t.heroLine1}
          <br />
          {t.heroLine2} <em>{t.heroAccent}</em>
        </h1>
        <p className="signin__body">{t.body}</p>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void navigate(paths.home, { replace: true })}
      >
        {t.continue}
      </button>
      <p className="signin__fine">{t.fine}</p>
    </div>
  )
}
