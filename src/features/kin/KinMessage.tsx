import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { KinErrorKey } from '../../lib/api/kin'

/** An error line (keys under kin.errors), like the profile's. */
export function KinMessage({ error }: { error: KinErrorKey | 'loadFailed' | null }) {
  const { t } = useTranslation()
  if (!error) return null
  return (
    <p className="form-msg" role="alert">
      <Icon name="alert" />
      {t(`kin.errors.${error}` as ParseKeys)}
    </p>
  )
}
