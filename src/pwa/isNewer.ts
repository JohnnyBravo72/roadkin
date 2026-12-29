/** Whether version `a` ("0.10.2") comes after `b`. */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number))
  const at = x.findIndex((part, i) => part !== (y[i] ?? 0))
  return at >= 0 && x[at] > (y[at] ?? 0)
}
