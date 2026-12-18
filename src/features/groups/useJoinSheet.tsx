import { useTranslation } from 'react-i18next'
import { useSheet } from '../../components/sheet/sheetContext'
import type { Group, GroupAnswer } from '../../lib/api/groups'
import { JoinSheet } from './GroupSheets'
import type { JoinWay } from './groupText'

/** Opens the join sheet. */
export function useJoinSheet() {
  const sheet = useSheet()
  const { t } = useTranslation()
  return (group: Group, way: JoinWay, onDone: (answer: GroupAnswer) => void) =>
    sheet.open(<JoinSheet group={group} way={way} onDone={onDone} />, {
      label: t(way === 'ask' ? 'groups.join.titleAsk' : 'groups.join.title', { group: group.name }),
    })
}
