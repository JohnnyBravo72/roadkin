import { lazy, Suspense } from 'react'

const AdminScreen = lazy(() => import('./AdminScreen'))
const AdminPartnersScreen = lazy(() => import('./AdminPartnersScreen'))
const AdminPartnerScreen = lazy(() => import('./AdminPartnerScreen'))
const AdminPartnerPlaceScreen = lazy(() => import('./AdminPartnerPlaceScreen'))
const AdminCategoriesScreen = lazy(() => import('./AdminCategoriesScreen'))
const AdminCategoryScreen = lazy(() => import('./AdminCategoryScreen'))
const AdminQuestsScreen = lazy(() => import('./AdminQuestsScreen'))
const AdminQuestScreen = lazy(() => import('./AdminQuestScreen'))
const AdminQuestThemeScreen = lazy(() => import('./AdminQuestThemeScreen'))
const AdminQuestCheckpointScreen = lazy(() => import('./AdminQuestCheckpointScreen'))
const AdminQuestSpotsScreen = lazy(() => import('./AdminQuestSpotsScreen'))
const AdminBadgesScreen = lazy(() => import('./AdminBadgesScreen'))
const AdminBadgeScreen = lazy(() => import('./AdminBadgeScreen'))
const AdminOfficialChallengesScreen = lazy(() => import('./AdminOfficialChallengesScreen'))
const AdminOfficialChallengeScreen = lazy(() => import('./AdminOfficialChallengeScreen'))
const AdminRoutesScreen = lazy(() => import('./AdminRoutesScreen'))
const AdminRouteDrawScreen = lazy(() => import('./AdminRouteDrawScreen'))
const AdminRouteScreen = lazy(() => import('./AdminRouteScreen'))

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

export function LazyAdminCategoriesScreen() {
  return (
    <Suspense fallback={null}>
      <AdminCategoriesScreen />
    </Suspense>
  )
}

export function LazyAdminCategoryScreen() {
  return (
    <Suspense fallback={null}>
      <AdminCategoryScreen />
    </Suspense>
  )
}

export function LazyAdminQuestsScreen() {
  return (
    <Suspense fallback={null}>
      <AdminQuestsScreen />
    </Suspense>
  )
}

export function LazyAdminQuestScreen() {
  return (
    <Suspense fallback={null}>
      <AdminQuestScreen />
    </Suspense>
  )
}

export function LazyAdminOfficialChallengesScreen() {
  return (
    <Suspense fallback={null}>
      <AdminOfficialChallengesScreen />
    </Suspense>
  )
}

export function LazyAdminOfficialChallengeScreen() {
  return (
    <Suspense fallback={null}>
      <AdminOfficialChallengeScreen />
    </Suspense>
  )
}

export function LazyAdminBadgesScreen() {
  return (
    <Suspense fallback={null}>
      <AdminBadgesScreen />
    </Suspense>
  )
}

export function LazyAdminBadgeScreen() {
  return (
    <Suspense fallback={null}>
      <AdminBadgeScreen />
    </Suspense>
  )
}

export function LazyAdminQuestSpotsScreen() {
  return (
    <Suspense fallback={null}>
      <AdminQuestSpotsScreen />
    </Suspense>
  )
}

export function LazyAdminQuestThemeScreen() {
  return (
    <Suspense fallback={null}>
      <AdminQuestThemeScreen />
    </Suspense>
  )
}

/** Admin › Routes (M12 task 3), in the same part of its own. */
export function LazyAdminRoutesScreen() {
  return (
    <Suspense fallback={null}>
      <AdminRoutesScreen />
    </Suspense>
  )
}

export function LazyAdminRouteDrawScreen() {
  return (
    <Suspense fallback={null}>
      <AdminRouteDrawScreen />
    </Suspense>
  )
}

export function LazyAdminRouteScreen() {
  return (
    <Suspense fallback={null}>
      <AdminRouteScreen />
    </Suspense>
  )
}

export function LazyAdminQuestCheckpointScreen() {
  return (
    <Suspense fallback={null}>
      <AdminQuestCheckpointScreen />
    </Suspense>
  )
}
