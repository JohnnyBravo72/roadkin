import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { HandleErrorKey, ProfileErrorKey } from '../../lib/api/profile'
import type { PhotoErrorKey } from '../../lib/image/avatarImage'

/** Every message the profile can show (keys under profile.errors in the language files). */
export type ProfileMessageKey =
  ProfileErrorKey | HandleErrorKey | PhotoErrorKey | 'fuelRange' | 'loadFailed'

/** An error line (prototype form message: paper text, warning icon; red is for SOS only). */
export function ProfileMessage({ error, id }: { error: ProfileMessageKey | null; id?: string }) {
  const { t } = useTranslation()
  if (!error) return null
  return (
    <p className="form-msg" role="alert" id={id}>
      <Icon name="alert" />
      {t(`profile.errors.${error}` as ParseKeys)}
    </p>
  )
}
