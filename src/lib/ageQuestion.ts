/**
 * "Are you 16 or older?", asked at the moment it matters (project owner, 30 Dec 2026). The database
 * refuses a rider who hasn't said so when they join, post, invite or write to someone
 * (`account.age`, `group.age`); nothing is saved then. The one place every such request passes
 * through asks the question and, after a yes, sends the same request again, so the rider's tap
 * simply goes on. SOS is never refused for this, so it never asks.
 */
const REFUSALS = ['account.age', 'group.age']

type Ask = () => Promise<boolean>
let ask: Ask | null = null
let asking: Promise<boolean> | null = null

/** AgeQuestion.tsx says how to ask; the returned function takes that back. */
export function setAgeQuestion(question: Ask): () => void {
  ask = question
  return () => {
    if (ask === question) ask = null
  }
}

async function refusedForAge(response: Response): Promise<boolean> {
  if (response.status !== 403) return false
  try {
    const { message } = (await response.clone().json()) as { message?: unknown }
    return REFUSALS.includes(String(message))
  } catch {
    return false
  }
}

/** The Supabase client's `fetch`. Two requests refused together share one question. */
export const fetchAskingAge: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  if (!ask || !(await refusedForAge(response))) return response
  asking ??= ask().finally(() => {
    asking = null
  })
  return (await asking) ? fetch(input, init) : response
}
