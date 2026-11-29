import sprite from './icons.svg?raw'
import './IconSprite.css'

/**
 * Inlines the icon sprite once, so every <Icon> can reference its symbols with <use href="#i-…">.
 * Inline (not a separate file) means icons work offline and never wait for a network request.
 * The markup is our own static file, copied from prototype/index.html.
 */
export function IconSprite() {
  return (
    <div className="icon-sprite" aria-hidden="true" dangerouslySetInnerHTML={{ __html: sprite }} />
  )
}
