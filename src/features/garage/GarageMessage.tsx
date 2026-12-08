import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'

/** An error line (paper text, gold warning icon: red is for SOS only). Keys under garage.errors. */
export function GarageMessage({ error }: { error: string | null }) {
  const { t } = useTranslation()
  if (!error) return null
  return (
    <p className="form-msg" role="alert">
      <Icon name="alert" />
      {t(`garage.errors.${error}` as ParseKeys)}
    </p>
  )
}
