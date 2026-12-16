/** A hook's last answer, with the question it answers (which rider or ride, which attempt). */
export interface Answered<S> {
  question: string
  state: S
}

/**
 * The answer to keep. The app asks the same question again by itself (a live change, coming back
 * to the front); when that fails, the good answer stays on screen instead of an error the rider
 * didn't ask for. A new question (another ride, "Try again", after saving) always shows its own
 * answer.
 */
export function nextAnswer<S extends { status: string }>(
  last: Answered<S> | null,
  next: Answered<S>,
): Answered<S> {
  const failedAgain =
    next.state.status === 'error' &&
    last?.question === next.question &&
    last.state.status === 'ready'
  return failedAgain ? last : next
}
