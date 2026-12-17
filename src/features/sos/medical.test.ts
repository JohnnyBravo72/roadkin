import { describe, expect, it, vi } from 'vitest'
import { forgetMedicalInfo, MAX_NOTES, medicalInfo, saveMedicalInfo } from './medical'

describe('medical information on this phone', () => {
  it('is kept, tidied and forgotten', () => {
    expect(medicalInfo()).toEqual({ bloodType: null, notes: '' })
    expect(saveMedicalInfo({ bloodType: 'AB−', notes: '  Penicillin allergy ' })).toBe(true)
    expect(medicalInfo()).toEqual({ bloodType: 'AB−', notes: 'Penicillin allergy' })
    forgetMedicalInfo()
    expect(medicalInfo()).toEqual({ bloodType: null, notes: '' })
  })

  it('emptied, it leaves nothing on the phone', () => {
    saveMedicalInfo({ bloodType: 'A+', notes: '' })
    saveMedicalInfo({ bloodType: null, notes: '   ' })
    expect(localStorage.getItem('roadkin.medical')).toBeNull()
  })

  it('never shows a blood type that is not one, and caps the notes', () => {
    localStorage.setItem(
      'roadkin.medical',
      JSON.stringify({ bloodType: 'Z+', notes: 'x'.repeat(MAX_NOTES + 50) }),
    )
    expect(medicalInfo().bloodType).toBeNull()
    expect(medicalInfo().notes).toHaveLength(MAX_NOTES)
    localStorage.setItem('roadkin.medical', 'not json')
    expect(medicalInfo()).toEqual({ bloodType: null, notes: '' })
  })

  it('says when the phone could not keep it', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(saveMedicalInfo({ bloodType: 'A+', notes: '' })).toBe(false)
    full.mockRestore()
  })
})
