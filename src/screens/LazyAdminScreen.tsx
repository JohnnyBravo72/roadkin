import { lazy, Suspense } from 'react'

const AdminScreen = lazy(() => import('./AdminScreen'))

/** The admin area as a part of its own: downloaded only when its address is opened. */
export function LazyAdminScreen() {
  return (
    <Suspense fallback={null}>
      <AdminScreen />
    </Suspense>
  )
}
