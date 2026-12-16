import { expect, it } from 'vitest'
import { nextAnswer } from './answered'

const ready = { question: 'ride#0', state: { status: 'ready' } }
const failed = { question: 'ride#0', state: { status: 'error' } }

it('keeps a good answer when the app asks the same question again and that fails', () => {
  expect(nextAnswer(ready, failed)).toBe(ready)
})

it('shows every new answer, a failure to a new question, and a failure after a failure', () => {
  const newer = { question: 'ride#0', state: { status: 'ready' } }
  expect(nextAnswer(ready, newer)).toBe(newer)
  const retried = { question: 'ride#1', state: { status: 'error' } }
  expect(nextAnswer(ready, retried)).toBe(retried)
  expect(nextAnswer(null, failed)).toBe(failed)
  expect(nextAnswer(failed, retried)).toBe(retried)
})
