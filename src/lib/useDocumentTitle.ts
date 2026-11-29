import { useEffect } from 'react'
import { strings } from '../i18n/strings'

/** Sets the browser tab title, e.g. "Quest · RoadKin" (also what history menus show). */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title}${strings.app.titleSuffix}`
  }, [title])
}
