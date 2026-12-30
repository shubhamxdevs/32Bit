// One source of truth for the crop the viewer displays and the server exports.
// A crop only discards edge pixels. It never stretches or enlarges the artwork.
export const formats = Object.freeze(['desktop', 'laptop', 'mobile', 'dp'])
export const phoneFits = {
  '20-9': { label: '20:9', x: 9, y: 20 },
  '19.5-9': { label: '19.5:9', x: 6, y: 13 },
  '18-9': { label: '18:9', x: 1, y: 2 },
  '16-9': { label: '16:9', x: 9, y: 16 },
}
export function phoneCrop(asset, format) {
  const { width: w, height: h } = asset
  if (!format) return null
  if (!Object.hasOwn(phoneFits, format)) throw new Error('Unknown screen shape')
  const { x, y } = phoneFits[format]
  const units = Math.floor(Math.min(w / x, h / y))
  const width = x * units,
    height = y * units
  if (width === w && height === h) return null
  return { width, height, left: Math.floor((w - width) / 2), top: Math.floor((h - height) / 2) }
}
export function meetsMinimum(d, w, h) {
  if (d === 'dp') return w === h && w >= 1024
  const r = w / h
  if (d === 'desktop') return w >= 1600 && h >= 900 && r >= 1.7 && r <= 3.65
  if (d === 'laptop') return w >= 1440 && h >= 900 && r >= 1.3 && r <= 1.81
  return d === 'mobile' && w >= 800 && h >= 1600 && r >= 0.38 && r <= 0.57
}
export const requirements = {
  dp: 'a square profile picture, at least 1024 × 1024',
  desktop: '1600 × 900 or larger, 16:9 or wider',
  laptop: '1440 × 900 or larger, 4:3 to 16:9',
  mobile: '800 × 1600 or larger, tall portrait (9:16 to 9:23.6)',
}
