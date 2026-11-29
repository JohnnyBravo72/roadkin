import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

/** Sets the browser tab title, e.g. "Quest · RoadKin" (also what history menus show). */
export function useDocumentTitle(title: string) {
  const { t } = useTranslation()
  const suffix = t('app.titleSuffix')

  useEffect(() => {
    document.title = `${title}${suffix}`
  }, [title, suffix])
}
