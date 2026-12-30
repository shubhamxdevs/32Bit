export { formats as devices } from '../shared.js'
export function fail(status, message) {
  throw Object.assign(new Error(message), { publicStatus: status })
}
export const limits = { bytes: 9_000_000_000, reads: 8_000_000, writes: 800_000 }
export function cycle(day, date = new Date()) {
  const y = date.getUTCFullYear(),
    m = date.getUTCMonth()
  const start = (month) =>
    new Date(Date.UTC(y, month, Math.min(day, new Date(Date.UTC(y, month + 1, 0)).getUTCDate())))
  return (date >= start(m) ? start(m) : start(m - 1)).toISOString().slice(0, 10)
}
