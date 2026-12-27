import { useEffect, useState } from 'react'
import { shownCategories, type Category } from '../../lib/api/categories'

/** Pitstop's categories for a page that only needs a name: null until read, or if they can't be. */
export function useCategories(): Category[] | null {
  const [categories, setCategories] = useState<Category[] | null>(null)
  useEffect(() => {
    let current = true
    void shownCategories().then((result) => current && result.ok && setCategories(result.value))
    return () => {
      current = false
    }
  }, [])
  return categories
}
