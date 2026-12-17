/**
 * Medical information (RK-211, D35): blood type and notes, for whoever helps the rider. Health data
 * is special-category data under the GDPR, so it lives only here, in this phone's storage. It is
 * never sent, logged or exported, and it goes when the rider signs out.
 */
export const BLOOD_TYPES = ['0−', '0+', 'A−', 'A+', 'B−', 'B+', 'AB−', 'AB+'] as const
export type BloodType = (typeof BLOOD_TYPES)[number]

export const MAX_NOTES = 500

export interface MedicalInfo {
  bloodType: BloodType | null
  notes: string
}

const KEY = 'roadkin.medical'
const NOTHING: MedicalInfo = { bloodType: null, notes: '' }

export function medicalInfo(): MedicalInfo {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<MedicalInfo> | null
    if (!kept) return NOTHING
    return {
      bloodType: BLOOD_TYPES.find((type) => type === kept.bloodType) ?? null,
      notes: typeof kept.notes === 'string' ? kept.notes.slice(0, MAX_NOTES) : '',
    }
  } catch {
    return NOTHING
  }
}

/** Whether the phone kept it. */
export function saveMedicalInfo({ bloodType, notes }: MedicalInfo): boolean {
  const tidy = notes.trim().slice(0, MAX_NOTES)
  try {
    if (!bloodType && !tidy) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify({ bloodType, notes: tidy }))
    return true
  } catch {
    return false
  }
}

export function forgetMedicalInfo(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept.
  }
}
