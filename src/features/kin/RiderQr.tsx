import { useMemo } from 'react'
import { encodeQR } from 'qr'

/** The empty edge a scanner needs around a QR, in modules (ISO 18004 asks for 4). */
const QUIET_ZONE = 4

/** A QR as one drawing: dark squares on paper, with its quiet edge. */
export function RiderQr({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const rows = encodeQR(text, 'raw', { ecc: 'medium', border: QUIET_ZONE })
    // Each run of dark squares in a row is one rectangle of the path.
    const runs = rows.flatMap((row, y) =>
      row.flatMap((dark, x) => {
        if (!dark || row[x - 1]) return []
        const end = row.indexOf(false, x)
        return [`M${x} ${y}h${end - x}v1h${x - end}z`]
      }),
    )
    return { size: rows.length, path: runs.join('') }
  }, [text])

  return (
    <svg className="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <path className="qr-code__dark" d={path} shapeRendering="crispEdges" />
    </svg>
  )
}
