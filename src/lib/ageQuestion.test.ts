import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchAskingAge, setAgeQuestion } from './ageQuestion'

const refused = (message: string, status = 403) =>
  new Response(JSON.stringify({ code: '42501', message }), { status })
const answers = (...responses: Response[]) => {
  const send = vi.fn<typeof fetch>()
  for (const response of responses) send.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', send)
  return send
}
let takeBack = () => {}
const asks = (answer: boolean) => {
  const question = vi.fn(async () => answer)
  takeBack = setAgeQuestion(question)
  return question
}

afterEach(() => {
  takeBack()
  vi.unstubAllGlobals()
})

describe('a request refused until the rider says they are 16', () => {
  it.each(['account.age', 'group.age'])(
    'asks and sends the same again after a yes (%s)',
    async (code) => {
      const send = answers(refused(code), new Response('"done"'))
      const question = asks(true)
      const init = { method: 'POST', body: '{"ride":"r1"}' }
      const response = await fetchAskingAge('https://x.test/rest/v1/rpc/join_ride', init)
      expect(await response.json()).toBe('done')
      expect(question).toHaveBeenCalledTimes(1)
      expect(send.mock.calls).toEqual([
        ['https://x.test/rest/v1/rpc/join_ride', init],
        ['https://x.test/rest/v1/rpc/join_ride', init],
      ])
    },
  )

  it('gives the refusal, still readable, when the question is closed', async () => {
    const send = answers(refused('account.age'))
    asks(false)
    const response = await fetchAskingAge('https://x.test')
    expect(await response.json()).toMatchObject({ message: 'account.age' })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('asks once for two requests refused together', async () => {
    answers(refused('account.age'), refused('account.age'), new Response('1'), new Response('2'))
    const question = asks(true)
    await Promise.all([fetchAskingAge('https://x.test/a'), fetchAskingAge('https://x.test/b')])
    expect(question).toHaveBeenCalledTimes(1)
  })

  it('leaves every other answer alone', async () => {
    const question = asks(true)
    for (const response of [
      new Response('[]'),
      refused('account.suspended'),
      refused('account.age', 500),
      new Response('not json', { status: 403 }),
    ]) {
      answers(response)
      expect(await fetchAskingAge('https://x.test')).toBe(response)
    }
    expect(question).not.toHaveBeenCalled()
  })
})
