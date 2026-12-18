import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { GroupABlockEnds } from '../../lib/api/groups'
import type { Loaded } from './useGroups'
import './Groups.css'

/**
 * In the block sheet, before the rider confirms (the owner's change of 18 Dec 2026): each group the
 * block ends a place in, by name. A block with a group's owner ends the place (D71, decision log).
 * If the question failed, one line says what a block does to groups in general.
 */
export function BlockGroupsNote({
  state,
  name,
}: {
  state: Loaded<GroupABlockEnds[]>
  name: string
}) {
  const { t } = useTranslation()
  if (state.status === 'loading') return null
  const lines =
    state.status === 'error'
      ? [t('kin.rider.blockGroupsUnknown')]
      : state.value.map((group) =>
          group.whoLeaves === 'me'
            ? t('kin.rider.blockLeavesGroup', { group: group.name })
            : t('kin.rider.blockRemovesFromGroup', { name, group: group.name }),
        )
  if (lines.length === 0) return null
  return (
    <ul className="block-groups">
      {lines.map((line) => (
        <li key={line}>
          <Icon name="groups" />
          {line}
        </li>
      ))}
    </ul>
  )
}
