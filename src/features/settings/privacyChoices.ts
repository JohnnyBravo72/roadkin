import { useTranslation } from 'react-i18next'
import {
  BIKES_VISIBILITIES,
  FINDABLE_BY,
  PROFILE_VISIBILITIES,
  QUEST_PROGRESS_VISIBILITIES,
  RIDES_VISIBILITIES,
  type PrivacySettings,
} from '../../lib/api/profile'
import type { Choice } from '../profile/ChoiceGroup'

/** One of the settings under Settings › Privacy › Who can see. */
export type PrivacySetting = keyof PrivacySettings

export type PrivacyChoices = {
  [K in PrivacySetting]: {
    title: string
    choices: Choice<PrivacySettings[K]>[]
    /** A line under the choices. */
    note?: string
  }
}

/** The privacy settings in the rider's language: title, choices with hints, note. */
export function usePrivacyChoices(): PrivacyChoices {
  const { t } = useTranslation()
  return {
    profileVisibility: {
      title: t('settings.privacy.profile'),
      choices: PROFILE_VISIBILITIES.map((value) => ({
        value,
        label: t(value === 'public' ? 'profile.profilePublic' : 'profile.profilePrivate'),
        hint: t(value === 'public' ? 'profile.profilePublicHint' : 'profile.profilePrivateHint'),
      })),
    },
    ridesVisibility: {
      title: t('settings.privacy.rides'),
      choices: RIDES_VISIBILITIES.map((value) => ({
        value,
        label: t(`settings.privacy.audience.${value}.label`),
        hint: t(
          value === 'nobody'
            ? 'settings.privacy.ridesNobodyHint'
            : 'settings.privacy.audience.kin.hint',
        ),
      })),
      note: t('settings.privacy.ridesNote'),
    },
    bikesVisibility: {
      title: t('settings.privacy.bikes'),
      choices: BIKES_VISIBILITIES.map((value) => ({
        value,
        label: t(`settings.privacy.bikesBy.${value}.label`),
        hint: t(`settings.privacy.bikesBy.${value}.hint`),
      })),
      note: t('settings.privacy.bikesNote'),
    },
    questProgressVisibility: {
      title: t('settings.privacy.quests'),
      choices: QUEST_PROGRESS_VISIBILITIES.map((value) => ({
        value,
        label: t(`settings.privacy.audience.${value}.label`),
        hint: t(`settings.privacy.audience.${value}.hint`),
      })),
      note: t('settings.privacy.questsNote'),
    },
    findableBy: {
      title: t('settings.privacy.find'),
      choices: FINDABLE_BY.map((value) => ({
        value,
        label: t(`settings.privacy.findBy.${value}.label`),
        hint: t(`settings.privacy.findBy.${value}.hint`),
      })),
      note: t('settings.privacy.findNote'),
    },
  }
}
