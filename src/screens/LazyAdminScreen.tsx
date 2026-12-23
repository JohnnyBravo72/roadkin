import { lazy, Suspense } from 'react'

const AdminScreen = lazy(() => import('./AdminScreen'))
const AdminPartnersScreen = lazy(() => import('./AdminPartnersScreen'))
const AdminPartnerScreen = lazy(() => import('./AdminPartnerScreen'))
const AdminPartnerPlaceScreen = lazy(() => import('./AdminPartnerPlaceScreen'))

/** The admin area as a part of its own: downloaded only when its address is opened. */
export function LazyAdminScreen() {
  return (
    <Suspense fallback={null}>
      <AdminScreen />
    </Suspense>
  )
}

/** Admin › Partners (M9 task 1), in the same part of its own. */
export function LazyAdminPartnersScreen() {
  return (
    <Suspense fallback={null}>
      <AdminPartnersScreen />
    </Suspense>
  )
}

export function LazyAdminPartnerScreen() {
  return (
    <Suspense fallback={null}>
      <AdminPartnerScreen />
    </Suspense>
  )
}

export function LazyAdminPartnerPlaceScreen() {
  return (
    <Suspense fallback={null}>
      <AdminPartnerPlaceScreen />
    </Suspense>
  )
}
