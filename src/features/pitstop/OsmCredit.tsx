import { useTranslation } from 'react-i18next'
import { OSM_COPYRIGHT_URL } from '../map/mapStyle'
import './Pitstop.css'

/**
 * "© OpenStreetMap contributors", linking to its copyright page, as the ODbL asks: wherever
 * Pitstop shows OpenStreetMap places: one small line at the end of a category's list and at the
 * bottom of a place's page, not on Services (the project owner, 28 Dec 2026), and in the SOS
 * sheet's breakdown help. The same words as on the maps.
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
