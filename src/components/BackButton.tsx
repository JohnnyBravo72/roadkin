import { useGoBack } from '../app/useGoBack'
import { strings } from '../i18n/strings'
import { Icon } from './icons/Icon'

export function BackButton() {
  const goBack = useGoBack()

  return (
    <button type="button" className="iconbtn" aria-label={strings.nav.back} onClick={goBack}>
      <Icon name="back" />
    </button>
  )
}
