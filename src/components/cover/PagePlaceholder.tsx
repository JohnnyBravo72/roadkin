import './Cover.css'

/** The first time on this phone: a page's facts, text and map as calm boxes while it loads. */
export function PagePlaceholder({ text }: { text: string }) {
  return (
    <div className="page-placeholder" aria-busy="true">
      <span className="visually-hidden">{text}</span>
      <span className="placeholder-line" />
      <span className="placeholder-line" />
      <div className="placeholder page-placeholder__box" />
    </div>
  )
}
