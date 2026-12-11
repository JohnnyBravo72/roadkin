import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { bikeLabel, type Bike } from '../../lib/api/garage'
import { BikeThumb } from '../garage/BikeThumb'
import '../garage/Garage.css'
import './RideOut.css'

interface WhichBikeProps {
  /** The rider's bikes, the main bike first. */
  bikes: readonly Bike[]
  /** The bike chosen so far; null: the main bike. */
  chosen: string | null
  onPick: (bikeId: string) => void
}

/**
 * "Which bike today?" (RK-170, D41): one row per bike, the chosen one marked. Only for this ride:
 * the main bike and the Ride button stay as they are.
 */
export function WhichBike({ bikes, chosen, onPick }: WhichBikeProps) {
  const { t } = useTranslation()
  const current = chosen ?? bikes.find((bike) => bike.isMain)?.id ?? null
  return (
    <div className="which-bike">
      <h2 className="h-m">{t('rideOut.bike.title')}</h2>
      <p className="profile-note">{t('rideOut.bike.note')}</p>
      <ul className="bike-list">
        {bikes.map((bike) => (
          <li key={bike.id}>
            <button
              type="button"
              className="card bike-row which-bike__row"
              aria-pressed={bike.id === current}
              onClick={() => onPick(bike.id)}
            >
              <BikeThumb bike={bike} />
              <span className="bike-row__text">
                <b>{bikeLabel(bike)}</b>
              </span>
              {bike.isMain ? (
                <span className="main-pill">
                  <Icon name="check" />
                  {t('garage.main')}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface BikeSheetProps {
  bikes: readonly Bike[]
  chosen: string | null
  onPick: (bikeId: string) => void
}

/**
 * "Which bike today?" as the sheet's content. It asks for the sheet itself: the screen that
 * opened it holds the sheet as it was before it opened, whose close() does nothing.
 */
export function WhichBikeSheet({ bikes, chosen, onPick }: BikeSheetProps) {
  const sheet = useSheet()
  return (
    <div className="wrap">
      <WhichBike
        bikes={bikes}
        chosen={chosen}
        onPick={(bikeId) => {
          sheet.close()
          onPick(bikeId)
        }}
      />
    </div>
  )
}
