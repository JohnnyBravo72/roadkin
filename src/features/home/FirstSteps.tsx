import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths, questPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import type { IconName } from '../../components/icons/iconNames'
import { useSheet } from '../../components/sheet/sheetContext'
import { startedAnyQuest } from '../../lib/api/checkins'
import { useKept } from '../../lib/kept/useKept'
import { InviteSheet } from '../kin/InviteSheet'
import { useMyKin } from '../kin/useMyKin'
import { usePhonePosition } from '../map/usePhonePosition'
import { inLanguage, todayHere } from '../quests/questText'
import { usePublishedQuests } from '../quests/usePublishedQuests'
import { endFirstStep, useFirstStepsOver } from './stepsOver'
import { nearestQuest } from './nearestQuest'
import './FirstSteps.css'

/**
 * Two next steps on a new rider's Home (project owner, 30 Dec 2026): a first quest near them, until
 * they start one, and inviting a friend, until they have one or send an invite. Shown only once it
 * is known that they are still to do.
 */
export function FirstSteps({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const over = useFirstStepsOver(riderId)
  const { state: kin } = useMyKin()
  const started = useKept('quests:started', 'mine', startedAnyQuest)

  const quest = !over.includes('quest') && started.value === false
  const invite = !over.includes('invite') && kin.status === 'ready' && kin.kin.length === 0
  // Both answers first, so the card doesn't grow under the rider's finger.
  const known =
    (over.includes('quest') || started.value !== undefined || started.error !== null) &&
    (over.includes('invite') || kin.status !== 'loading')
  if (!known || (!quest && !invite)) return null

  return (
    <section className="card card--flush first-steps" aria-labelledby="first-steps">
      <h2 className="eyebrow first-steps__title" id="first-steps">
        {t('screens.home.next.title')}
      </h2>
      {quest ? <QuestStep onHide={() => endFirstStep(riderId, 'quest')} /> : null}
      {invite ? (
        <Step
          icon="users"
          label={t('kin.invite.open')}
          text={t('screens.home.next.inviteText')}
          onOpen={() => sheet.open(<InviteSheet />, { label: t('kin.invite.open') })}
          onHide={() => endFirstStep(riderId, 'invite')}
        />
      ) : null}
    </section>
  )
}

/**
 * The nearest quest is worked out on the phone; the position is never sent or kept. Where location
 * is allowed already, its name and distance are there at once; otherwise a tap asks. Without a
 * position, the tap opens the Quest tab.
 */
function QuestStep({ onHide }: { onHide: () => void }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { phone, locate } = usePhonePosition()
  const thematic = usePublishedQuests('thematic')
  const partner = usePublishedQuests('partner')
  const [looking, setLooking] = useState(false)
  const quests = [...(thematic.value ?? []), ...(partner.value ?? [])]
  const near = phone ? nearestQuest(quests, phone, todayHere()) : null

  async function open() {
    if (looking) return
    setLooking(true)
    const at = phone ?? (await locate())
    setLooking(false)
    const found = at ? nearestQuest(quests, at, todayHere()) : null
    void navigate(found ? questPath(found.quest.id) : paths.quest)
  }

  return (
    <Step
      icon="flag"
      label={t('screens.home.next.quest')}
      text={
        looking
          ? t('screens.home.next.looking')
          : near
            ? `${inLanguage(near.quest.title, i18n.language)} · ${t('quests.near.km', { count: Math.round(near.km) })}`
            : t('screens.home.next.questText')
      }
      onOpen={() => void open()}
      onHide={onHide}
    />
  )
}

function Step({
  icon,
  label,
  text,
  onOpen,
  onHide,
}: {
  icon: IconName
  label: string
  text: string
  onOpen: () => void
  onHide: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="first-step">
      <button type="button" className="first-step__open" onClick={onOpen}>
        <Icon name={icon} />
        <span className="first-step__text">
          <b>{label}</b>
          <small aria-live="polite">{text}</small>
        </span>
      </button>
      <button
        type="button"
        className="first-step__hide"
        aria-label={t('screens.home.next.hide', { step: label })}
        onClick={onHide}
      >
        <Icon name="x" />
      </button>
    </div>
  )
}
