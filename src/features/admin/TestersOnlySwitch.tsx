import { useTranslation } from 'react-i18next'
import { SwitchRow } from '../../components/screen/SwitchRow'

/**
 * "Only for testers" (project owner, 30 Dec 2026) on a quest, badge, partner, route,
 * official challenge or quest theme: published,
 * but only the tester list and admins see it. The database decides (*_testers_only.sql); it can be
 * switched at any time.
 */
export function TestersOnlySwitch({
  checked,
  disabled,
  hint,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  /** Instead of the usual line under it. */
  hint?: string
  onChange: (on: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="card card--flush">
      <SwitchRow
        label={t('admin.testersOnly.label')}
        hint={hint ?? t('admin.testersOnly.hint')}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  )
}
