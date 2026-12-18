import { useEffect, useState } from 'react'
import { myStaffRole, type StaffRole } from '../../lib/api/staff'

export type StaffRoleState =
  { status: 'loading' } | { status: 'ready'; role: StaffRole | null } | { status: 'error' }

/** The signed-in rider's staff role, asked once per rider. Nobody's role for a visitor. */
export function useStaffRole(riderId: string | null): StaffRoleState {
  const [answer, setAnswer] = useState<{ riderId: string; state: StaffRoleState } | null>(null)

  useEffect(() => {
    if (!riderId) return
    let current = true
    void myStaffRole().then((result) => {
      if (!current) return
      setAnswer({
        riderId,
        state: result.ok ? { status: 'ready', role: result.value } : { status: 'error' },
      })
    })
    return () => {
      current = false
    }
  }, [riderId])

  if (!riderId) return { status: 'ready', role: null }
  return answer?.riderId === riderId ? answer.state : { status: 'loading' }
}
