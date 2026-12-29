import { shownCategories, type Category } from '../../lib/api/categories'
import type { KinErrorKey } from '../../lib/api/kin'
import { useKept } from '../../lib/kept/useKept'

/** Pitstop's categories, as last loaded at once, then asked again. */
export function useShownCategories() {
  return useKept<Category[], KinErrorKey>('categories', 'public', shownCategories)
}

/** For a page that only needs a name: null until read, or if they can't be. */
export function useCategories(): Category[] | null {
  return useShownCategories().value ?? null
}
