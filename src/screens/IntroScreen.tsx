import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import questsPhoto from '../assets/intro/quests.webp'
import ridePreparedPhoto from '../assets/intro/ride-prepared.webp'
import rideTogetherPhoto from '../assets/intro/ride-together.webp'
import { BrandRow } from '../components/BrandRow'
import { Icon } from '../components/icons/Icon'
import { useAuth } from '../features/auth/authContext'
import { isGuest } from '../features/auth/guest'
import { setIntroSeen } from '../features/onboarding/introSeen'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useSwipe } from '../lib/useSwipe'
import { startSlide } from '../start/startScreen'
import './IntroScreen.css'

/** The three slides: what the app does (RK-029). Slide 3 promises of SOS only what it does now. */
const SLIDES = [
  { id: 'rideTogether', photo: rideTogetherPhoto },
  { id: 'quests', photo: questsPhoto },
  { id: 'ridePrepared', photo: ridePreparedPhoto },
] as const

type Direction = 'next' | 'previous' | 'none'

/**
 * The intro on first launch (RK-029), before Sign in: three slides with Next and Skip, dots that
 * go straight to a slide, and sideways swipes. Skip or Get started marks it seen on this device.
 * Focus stays on the control that changed the slide; the new slide is announced instead.
 */
export function IntroScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { status } = useAuth()
  // Carries on where the first screen inside index.html had got to (src/start/).
  const [current, setCurrent] = useState<{ index: number; direction: Direction }>(() => ({
    index: startSlide(),
    direction: 'none',
  }))
  useDocumentTitle(t('intro.title'))

  const { index, direction } = current
  const last = SLIDES.length - 1
  const slide = SLIDES[index]

  function show(next: number) {
    if (next < 0 || next > last || next === index) return
    setCurrent({ index: next, direction: next > index ? 'next' : 'previous' })
  }

  function finish() {
    setIntroSeen()
    // Normally on to Sign in; someone already signed in or a guest (who opened this address
    // directly) goes on to Home.
    const signedInOrGuest = status === 'signedIn' || isGuest()
    void navigate(signedInOrGuest ? paths.home : paths.signIn, { replace: true })
  }

  const swipe = useSwipe({ onLeft: () => show(index + 1), onRight: () => show(index - 1) })

  return (
    <div className="intro" {...swipe}>
      {/* Mood only (the text says it all): all three load at once and cross-fade. */}
      <div className="intro__photos" aria-hidden="true">
        {SLIDES.map(({ id, photo }, i) => (
          <img
            key={id}
            className={i === index ? 'intro__photo is-on' : 'intro__photo'}
            src={photo}
            alt=""
          />
        ))}
      </div>

      <div className="wrap intro__content">
        <BrandRow />

        {/* Stays in place while its content changes, so screen readers announce each slide. */}
        <div className="intro__text" aria-live="polite">
          <div key={slide.id} className="intro__slide" data-dir={direction}>
            <span className="eyebrow intro__eyebrow">{t(`intro.${slide.id}.eyebrow`)}</span>
            <h1 className="h-xl">{t(`intro.${slide.id}.title`)}</h1>
            <p className="intro__body">{t(`intro.${slide.id}.body`)}</p>
          </div>
        </div>

        <div className="intro__dots" role="group" aria-label={t('intro.steps')}>
          {SLIDES.map(({ id }, i) => (
            <button
              key={id}
              type="button"
              className="intro__dot"
              aria-label={t('intro.step', { n: i + 1, total: SLIDES.length })}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => show(i)}
            />
          ))}
        </div>

        <div className="intro__actions">
          {index < last && (
            <button type="button" className="btn btn-ghost" onClick={finish}>
              {t('intro.skip')}
            </button>
          )}
          {/* One button throughout (Next, then Get started), so it keeps keyboard focus. */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={index < last ? () => show(index + 1) : finish}
          >
            {index < last ? t('intro.next') : t('intro.start')}
            <Icon name="next" />
          </button>
        </div>
      </div>
    </div>
  )
}
