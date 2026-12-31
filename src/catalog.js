import seeds from '../server/seeds.json' with { type: 'json' }

const key = '32bit.public.catalog.v1'
const day = 86400000
const formats = ['desktop', 'laptop', 'mobile', 'dp']
const positive = (n) => Number.isSafeInteger(n) && n > 0
const seedIds = new Map(seeds.map((s) => [s.id, s]))

// Only the public fields used by cards, viewer and Studio can enter browser storage.
// Rebuild all image paths from trusted seeds or a validated public set ID.
function normalize(data) {
  if (!Array.isArray(data)) throw Error('Invalid catalog')
  const ids = new Set()
  return data.map((row) => {
    const { id, title, category, color, position, mood, tags, downloads, sample, featured } = row
    const seed = sample && seedIds.get(id)
    if (
      typeof id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(id) ||
      ids.has(id) ||
      typeof sample !== 'boolean' ||
      (sample && !seed) ||
      ![title, category, color, position, mood, tags].every((v) => typeof v === 'string') ||
      !Number.isSafeInteger(downloads) ||
      downloads < 0 ||
      typeof featured !== 'boolean'
    )
      throw Error('Invalid wallpaper record')
    ids.add(id)
    const assets = {}
    for (const d of formats) {
      const a = row.assets[d]
      if (!a && d === 'dp' && !sample) continue
      const { width, height, bytes, ext } = a
      if (![width, height, bytes].every(positive) || !['jpg', 'png', 'webp'].includes(ext))
        throw Error('Invalid image metadata')
      const thumb = seed ? seed.assets[d].thumb : '/api/previews/' + id + '/' + d
      assets[d] = { width, height, bytes, ext, thumb }
    }
    return {
      id,
      title,
      category,
      color,
      position,
      mood,
      tags,
      downloads,
      sample,
      featured,
      assets,
      hero: seed ? seed.hero : assets.desktop.thumb,
    }
  })
}
export const bundled = normalize(
  seeds.map((s, i) => ({ ...s, sample: true, downloads: 0, featured: i === 0 })),
)

export function initialCatalog() {
  try {
    const { at, rows } = JSON.parse(localStorage.getItem(key))
    const age = Date.now() - at
    if (Number.isFinite(at) && age >= 0 && age < day) {
      // Prefer available local art while cloud thumbnails wake up. Honor cached deletions.
      return normalize(rows).sort((a, b) => Number(b.sample) - Number(a.sample))
    }
  } catch {
    /* Missing, disabled, full or malformed storage is harmless. */
  }
  return bundled
}
export function acceptCatalog(data) {
  const rows = normalize(data)
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), rows }))
  } catch {
    /* Storage is optional. */
  }
  return rows
}
