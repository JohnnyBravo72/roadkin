import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { downloadCheckinPhoto, myRunPhotos, type CheckpointState } from '../../lib/api/checkins'
import type { Checkpoint } from '../../lib/api/quests'
import { inLanguage } from './questText'

export interface DoneStop {
  stop: Checkpoint
  number: number
  state: CheckpointState
}

/**
 * The stops the rider has checked in at (D90), folded: each with their own photo, which is
 * downloaded only when the list is first opened.
 */
export function DoneStops({ stops, runId }: { stops: DoneStop[]; runId: string }) {
  const { t, i18n } = useTranslation()
  const [opened, setOpened] = useState(false)
  const [photos, setPhotos] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!opened) return
    let current = true
    const urls: string[] = []
    void myRunPhotos(runId).then((result) => {
      if (!result.ok) return
      for (const { checkpointId, path } of result.value) {
        void downloadCheckinPhoto(path).then((blob) => {
          if (!blob || !current) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          setPhotos((last) => ({ ...last, [checkpointId]: url }))
        })
      }
    })
    return () => {
      current = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [opened, runId])

  return (
    <details
      className="card card--flush quest-done"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true)
      }}
    >
      <summary>
        <Icon name="check" />
        {t('quests.stop.done')}
        <span className="num">{stops.length}</span>
        <Icon name="next" className="quest-done__chevron" />
      </summary>
      <ol>
        {stops.map(({ stop, number, state }) => {
          const name = inLanguage(stop.name, i18n.language)
          return (
            <li key={stop.id}>
              {photos[stop.id] ? (
                <img src={photos[stop.id]} alt={t('quests.stop.photoAlt', { name })} />
              ) : (
                <span className="quest-done__photo" aria-hidden="true">
                  <Icon name="camera" />
                </span>
              )}
              <span className="quest-done__text">
                <b>
                  <span className="num">{number}.</span> {name}
                </b>
                <span
                  className={state === 'done' ? 'quest-state is-done' : 'quest-state is-checking'}
                >
                  <Icon name="check" />
                  {t(state === 'done' ? 'quests.progress.done' : 'quests.progress.checking')}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </details>
  )
}
