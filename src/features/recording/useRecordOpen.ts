import { useEffect, useState } from 'react'
import { recordOpenToMe } from '../../lib/api/rides'

const OPEN_KEY = 'roadkin.recordOpen'

/** Whether this rider may record (D93). Without an answer the last one stands: a ride can start
 * without a network. */
export function useRecordOpen(riderId: string | null): boolean {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY))
  useEffect(() => {
    if (!riderId) return
    let current = true
    void recordOpenToMe().then((answer) => {
      if (answer === null) return
      if (answer) localStorage.setItem(OPEN_KEY, riderId)
      else localStorage.removeItem(OPEN_KEY)
      if (current) setOpen(answer ? riderId : null)
    })
    return () => {
      current = false
    }
  }, [riderId])
  return riderId !== null && open === riderId
}
