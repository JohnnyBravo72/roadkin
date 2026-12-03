import { describe, expect, it } from 'vitest'
import { isConfirmWord } from './confirmWord'

describe('isConfirmWord', () => {
  it.each(['DELETE', 'delete', 'Delete', '  DELETE ', 'DELETE\n'])(
    '"%s" confirms DELETE',
    (typed) => {
      expect(isConfirmWord(typed, 'DELETE')).toBe(true)
    },
  )

  it.each(['DZĒST', 'dzēst', 'DZEST', 'dzest', 'Dzēst ', 'DZĒST'])(
    '"%s" confirms DZĒST',
    (typed) => {
      expect(isConfirmWord(typed, 'DZĒST')).toBe(true)
    },
  )

  it.each(['', ' ', 'DELET', 'DELETED', 'DEL ETE', 'yes', 'DZĒST'])(
    '"%s" does not confirm DELETE',
    (typed) => {
      expect(isConfirmWord(typed, 'DELETE')).toBe(false)
    },
  )

  it('the word in the other language does not count', () => {
    expect(isConfirmWord('DELETE', 'DZĒST')).toBe(false)
  })

  it('no word, no confirmation', () => {
    expect(isConfirmWord('', '')).toBe(false)
  })
})
