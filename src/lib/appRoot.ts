/** The app's root address (…/roadkin/), which answers HTTP 200 on GitHub Pages. */
export function appRoot(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href
}
