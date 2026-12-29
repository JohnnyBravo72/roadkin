import './Cover.css'

/** The first time on this phone: picture cards in their sizes, dark and still, while they load. */
export function CardPlaceholders({ text, wide = true }: { text: string; wide?: boolean }) {
  return (
    <div className="card-placeholders" aria-busy="true">
      <span className="visually-hidden">{text}</span>
      {[1, 2, 3].map((key) => (
        <div key={key} className="placeholder card-placeholder">
          <span
            className={wide ? 'card-placeholder__picture is-wide' : 'card-placeholder__picture'}
          />
          <span className="card-placeholder__body">
            <span className="placeholder-line" />
            <span className="placeholder-line" />
          </span>
        </div>
      ))}
    </div>
  )
}
