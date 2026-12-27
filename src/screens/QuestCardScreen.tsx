import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import {
  CARD_PHOTOS,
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

/** A check-in photo on the page: to draw, and to show small when the rider picks. */
interface Shot {
  id: string
  /** Its checkpoint's number and name. */
  name: string
  photo: CardPhoto
  url: string
}

type Ready = {
  title: string
  date: string
  checkpoints: number
  points: number | null
  shots: Shot[]
}

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'notComplete' }
  | { status: 'ready'; card: Ready }

const FORMATS: CardFormat[] = ['story', 'post']

/**
 * Loads a stored photo as something a canvas can draw; null if it can't. `small`: scaled down, as
 * 30 full photos would take more memory than a phone has to spare.
 */
async function photoOf(
  path: string,
  small: boolean,
): Promise<{ photo: CardPhoto; url: string } | null> {
  const blob = await downloadCheckinPhoto(path)
  if (!blob) return null
  try {
    const image = await (small
      ? createImageBitmap(blob, { resizeWidth: 800 }).catch(() => createImageBitmap(blob))
      : createImageBitmap(blob))
    return {
      photo: { image, width: image.width, height: image.height },
      url: URL.createObjectURL(blob),
    }
  } catch {
    return null
  }
}

/**
 * A completed quest's card (M10 task 4, RK-177, RK-142; /quests/<id>/card): made on this phone
 * from the rider's own check-in photos, never stored on the server; no map and no coordinates.
 * All the photos up to nine; with more, the rider picks nine (D85). The date and time it was done.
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
  const [state, setState] = useState<State>({ status: 'loading' })
  /** The photos on the card, when there are more than fit. */
  const [picked, setPicked] = useState<string[]>([])
  const [format, setFormat] = useState<CardFormat>('story')
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const lang = i18n.language

  useEffect(() => {
    let current = true
    const urls: string[] = []
    async function load(): Promise<State> {
      const [quest, progress] = await Promise.all([questDetail(questId), myQuestProgress(questId)])
      if (!quest.ok || !progress.ok) return { status: 'error' }
      if (!quest.value || progress.value?.status !== 'completed') return { status: 'notComplete' }
      const run = progress.value
      const [paid, stored] = await Promise.all([questPoints(run.runId), myRunPhotos(run.runId)])
      // In the quest's order.
      const order = new Map(quest.value.checkpoints.map((c, i) => [c.id, i]))
      const all = (stored.ok ? stored.value : []).sort(
        (a, b) => (order.get(a.checkpointId) ?? 0) - (order.get(b.checkpointId) ?? 0),
      )
      const loaded = await Promise.all(all.map((one) => photoOf(one.path, all.length > 4)))
      const shots = loaded.flatMap((one, i): Shot[] => {
        if (!one) return []
        urls.push(one.url)
        const at = order.get(all[i].checkpointId) ?? 0
        const place = quest.value?.checkpoints[at]
        return [{ id: all[i].path, name: `${at + 1}. ${inLanguage(place?.name, lang)}`, ...one }]
      })
      return {
        status: 'ready',
        card: {
          title: inLanguage(quest.value.title, lang),
          date: new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
            dateStyle: 'long',
            timeStyle: 'short',
          }).format(new Date(run.completedAt ?? Date.now())),
          checkpoints: quest.value.checkpoints.length,
          points: paid.ok ? paid.value : null,
          shots,
        },
      }
    }
    void load().then((next) => {
      if (!current) return urls.forEach((url) => URL.revokeObjectURL(url))
      if (next.status === 'ready') {
        setPicked(next.card.shots.slice(0, CARD_PHOTOS).map((shot) => shot.id))
      }
      setState(next)
    })
    return () => {
      current = false
      urls.forEach((url) => URL.revokeObjectURL(url))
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
          photos: card.shots.filter((shot) => picked.includes(shot.id)).map((shot) => shot.photo),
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
  }, [card, picked, format, t])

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
      {state.card.shots.length > CARD_PHOTOS ? (
        <section aria-labelledby="card-photos">
          <h2 className="h-m" id="card-photos">
            {t('quests.card.pick', { max: CARD_PHOTOS })}
          </h2>
          <p className="screen-note" aria-live="polite">
            {t('quests.card.picked', { count: picked.length, max: CARD_PHOTOS })}
          </p>
          <div className="card-photos">
            {state.card.shots.map((shot) => {
              const on = picked.includes(shot.id)
              return (
                <button
                  key={shot.id}
                  type="button"
                  className="card-photo"
                  aria-pressed={on}
                  aria-label={shot.name}
                  // Nine at most, and at least one.
                  disabled={on ? picked.length === 1 : picked.length >= CARD_PHOTOS}
                  onClick={() =>
                    setPicked(on ? picked.filter((id) => id !== shot.id) : [...picked, shot.id])
                  }
                >
                  <img src={shot.url} alt="" />
                  {on ? <Icon name="check" /> : null}
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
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
