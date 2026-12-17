import { useEffect } from 'react'
import { myContacts } from '../../lib/api/contacts'
import { useAuth } from '../auth/authContext'
import { useInboxVersion } from '../live/liveContext'
import { keepContacts } from './keptContacts'

/**
 * Keeps this phone's copy of the contacts up to date, for an SOS without internet: at every start,
 * when the app comes back, and when one opts out (which lands in the inbox). Draws nothing.
 */
export function KeepContacts() {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const live = useInboxVersion()

  useEffect(() => {
    if (!riderId) return
    let current = true
    void myContacts().then((result) => {
      if (current && result.ok) keepContacts(result.value)
    })
    return () => {
      current = false
    }
  }, [riderId, live])

  return null
}
