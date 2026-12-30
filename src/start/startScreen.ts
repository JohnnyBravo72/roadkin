/**
 * The first screen inside index.html (start.html, start.css, start.js; project owner, 30 Dec 2026:
 * something useful within 2 to 3 seconds on a slow phone, never a dark page). It works on its own
 * until the app is there; these hand it over.
 */
declare global {
  interface Window {
    roadkinStart?: { slide: number }
  }
}

/** The intro's slide the rider had got to before the app took over. */
export function startSlide(): number {
  return window.roadkinStart?.slide ?? 0
}

/** Takes the first screen away once the app's own first screen is there (at most 5 s later). */
export function handOverStart(root: HTMLElement): void {
  const start = document.getElementById('start')
  if (!start) return
  const done = () => {
    observer.disconnect()
    clearTimeout(late)
    start.remove()
  }
  const observer = new MutationObserver(() => {
    if (root.querySelector('h1')) done()
  })
  const late = setTimeout(done, 5000)
  observer.observe(root, { childList: true, subtree: true })
}
