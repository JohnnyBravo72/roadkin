import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminPartnerPlacePath } from '../../../app/paths'
import { adminPartnerPlaces, type PartnerPlace } from '../../../lib/api/partners'

/** A saved partner's places, oldest first, each opening its own page; and Add place. */
export function PartnerPlaces({ partnerId }: { partnerId: string }) {
  const { t, i18n } = useTranslation()
  const [places, setPlaces] = useState<PartnerPlace[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void adminPartnerPlaces(partnerId).then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setPlaces(result.value)
    })
    return () => {
      current = false
    }
  }, [partnerId])

  const lang = i18n.language as 'en' | 'lv' | 'ru'
  return (
    <div className="profile-field">
      <span className="profile-label">{t('admin.places.title')}</span>
      {failed ? <p className="profile-note">{t('admin.failed')}</p> : null}
      {places?.length === 0 ? <p className="profile-note">{t('admin.places.none')}</p> : null}
      {places?.length ? (
        <ul className="card card--flush row-list">
          {places.map((place) => (
            <li key={place.id}>
              <Link to={adminPartnerPlacePath(partnerId, place.id)} className="admin-partner">
                <b>{place.name[lang] ?? place.name.en ?? place.address}</b>
                <small>{place.address}</small>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Link to={adminPartnerPlacePath(partnerId, 'new')} className="btn btn-ghost">
        {t('admin.places.add')}
      </Link>
    </div>
  )
}
