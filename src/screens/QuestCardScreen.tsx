import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useLongDate } from '../features/kin/useLongDate'
import {
  cardLook,
  drawCard,
  type CardFormat,
  type CardPhoto,
} from '../features/quests/completionCard'
import { inLanguage } from '../features/quests/questText'
import { downloadCheckinPhoto, myQuestProgress, myRunPhotos } from '../lib/api/checkins'
import { questPoints } from '../lib/api/points'
import { questDetail } from '../lib/api/quests'
import '../features/quests/Quests.css'

type Ready = {
  title: string
  date: string
  checkpoints: number
  points: number | null
  photos: CardPhoto[]
}

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'notComplete' }
  | { status: 'ready'; card: Ready }

const FORMATS: CardFormat[] = ['story', 'post']

/** Loads a stored photo as something a canvas can draw; null if it can't. */
async function photoOf(path: string): Promise<CardPhoto | null> {
  const blob = await downloadCheckinPhoto(path)
  if (!blob) return null
  try {
    const image = await createImageBitmap(blob)
    return { image, width: image.width, height: image.height }
  } catch {
    return null
  }
}

/**
 * A completed quest's card (M10 task 4, RK-177, RK-142; /quests/<id>/card): made on this phone
 * from the rider's own check-in photos, never stored on the server; no map and no coordinates.
 * Story or post, then Share (the phone's share sheet with the picture) or Download.
 */
export function QuestCardScreen() {
  const { t } = useTranslation()
  const { questId = '' } = useParams()
  return (
    <SubScreen
      title={t('quests.card.title')}
      eyebrow={t('screens.quest.title')}
      fallback={questId ? questPath(questId) : paths.quest}
    >
      <QuestCard key={questId} questId={questId} />
    </SubScreen>
  )
}

function QuestCard({ questId }: { questId: string }) {
  const { t, i18n } = useTranslation()
  const longDate = useLongDate()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [format, setFormat] = useState<CardFormat>('story')
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const lang = i18n.language

  useEffect(() => {
    let current = true
    async function load(): Promise<State> {
      const [quest, progress] = await Promise.all([questDetail(questId), myQuestProgress(questId)])
      if (!quest.ok || !progress.ok) return { status: 'error' }
      if (!quest.value || progress.value?.status !== 'completed') return { status: 'notComplete' }
      const run = progress.value
      const [paid, stored] = await Promise.all([questPoints(run.runId), myRunPhotos(run.runId)])
      // In the quest's order, at most four.
      const order = new Map(quest.value.checkpoints.map((c, i) => [c.id, i]))
      const paths = (stored.ok ? stored.value : [])
        .sort((a, b) => (order.get(a.checkpointId) ?? 0) - (order.get(b.checkpointId) ?? 0))
        .slice(0, 4)
        .map((photo) => photo.path)
      const photos = (await Promise.all(paths.map(photoOf))).filter(
        (photo): photo is CardPhoto => photo !== null,
      )
      return {
        status: 'ready',
        card: {
          title: inLanguage(quest.value.title, lang),
          date: longDate(run.completedAt ?? new Date().toISOString()),
          checkpoints: quest.value.checkpoints.length,
          points: paid.ok ? paid.value : null,
          photos,
        },
      }
    }
    void load().then((next) => {
      if (current) setState(next)
    })
    return () => {
      current = false
    }
    // The card is made once per visit; the language and date read when it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questId])

  // Drawn again for the other format, with the fonts the page has loaded.
  const card = state.status === 'ready' ? state.card : null
  useEffect(() => {
    const canvas = canvasRef.current
    if (!card || !canvas) return
    let current = true
    void document.fonts.ready.then(() => {
      if (!current) return
      const facts = [
        card.date,
        t('quests.checkpoints', { count: card.checkpoints }),
        ...(card.points ? [t('quests.points', { count: card.points })] : []),
      ]
      drawCard(
        canvas,
        format,
        {
          photos: card.photos,
          eyebrow: t('quests.card.complete'),
          title: card.title,
          facts,
          brand: [t('app.brandRoad'), t('app.brandKin')],
        },
        cardLook(),
      )
    })
    return () => {
      current = false
    }
  }, [card, format, t])

  function picture(): Promise<File | null> {
    const canvas = canvasRef.current
    if (!canvas) return Promise.resolve(null)
    return new Promise((resolve) =>
      canvas.toBlob(
        (blob) =>
          resolve(
            blob ? new File([blob], `roadkin-quest-${format}.jpg`, { type: 'image/jpeg' }) : null,
          ),
        'image/jpeg',
        0.92,
      ),
    )
  }

  async function share() {
    setBusy(true)
    const file = await picture()
    setBusy(false)
    if (!file) return
    try {
      await navigator.share({ files: [file], title: card?.title })
    } catch {
      // Closed without sharing.
    }
  }

  async function download() {
    setBusy(true)
    const file = await picture()
    setBusy(false)
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('quests.card.making')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('quests.card.failed')}
      </p>
    )
  }
  if (state.status === 'notComplete') {
    return <p className="screen-text">{t('quests.card.notComplete')}</p>
  }

  const canShare =
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([''], 'card.jpg', { type: 'image/jpeg' })] })
  return (
    <>
      <p className="screen-text">{t('quests.card.intro')}</p>
      <div className="chips" role="group" aria-label={t('quests.card.format')}>
        {FORMATS.map((key) => (
          <button
            key={key}
            type="button"
            className="chip hit"
            aria-pressed={format === key}
            onClick={() => setFormat(key)}
          >
            {t(`quests.card.${key}`)}
          </button>
        ))}
      </div>
      <canvas
        ref={canvasRef}
        className={`quest-card-canvas is-${format}`}
        role="img"
        aria-label={t('quests.card.alt', { title: state.card.title })}
      />
      {canShare ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void share()}
        >
          <Icon name="share" />
          {t('quests.card.share')}
        </button>
      ) : null}
      <button
        type="button"
        className={canShare ? 'btn btn-ghost' : 'btn btn-primary'}
        disabled={busy}
        onClick={() => void download()}
      >
        <Icon name="download" />
        {t('quests.card.download')}
      </button>
    </>
  )
}
