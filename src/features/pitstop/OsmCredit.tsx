import { useTranslation } from 'react-i18next'
import { OSM_COPYRIGHT_URL } from '../map/mapStyle'
import './Pitstop.css'

/**
 * "© OpenStreetMap contributors", linking to its copyright page, as the ODbL asks: wherever
 * Pitstop shows OpenStreetMap places (a category's list, a place's page, and Services when a
 * row's count includes them; the project owner, 25 Dec 2026). The same words as on the maps.
 */
export function OsmCredit({ note }: { note?: string }) {
  const { t } = useTranslation()
  return (
    <p className="osm-credit">
      {note ? <span>{note}</span> : null}
      <a href={OSM_COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">
        {t('map.credit.osm')}
      </a>
    </p>
  )
}
