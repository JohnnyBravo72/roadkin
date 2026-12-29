/** How long the first screen waits for its letters, at most. */
const PATIENCE_MS = 400

/**
 * The app's fonts for this language, loaded before anything is drawn, so no line changes its place
 * when they arrive (project owner, 29 Dec 2026: nothing jumps). From the phone it takes a few
 * milliseconds; on a slow first visit the screen comes without them.
 */
export async function fontsReady(language: string): Promise<void> {
  if (typeof document.fonts?.load !== 'function') return
  const letters = language === 'ru' ? 'Aя1' : language === 'lv' ? 'Aā1' : 'A1'
  await Promise.race([
    Promise.allSettled(
      ['1em "Onest Variable"', '1em "Unbounded Variable"'].map((font) =>
        document.fonts.load(font, letters),
      ),
    ),
    new Promise((done) => setTimeout(done, PATIENCE_MS)),
  ])
}
