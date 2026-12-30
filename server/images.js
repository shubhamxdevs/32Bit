import { meetsMinimum, requirements } from '../shared.js'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { devices, fail } from './common.js'
sharp.cache({ memory: 48, items: 30 })
export async function prepareSet(id, files, fields = devices) {
  if (!files || fields.some((d) => files[d]?.length !== 1))
    fail(400, 'Include one image for each required format.')
  const seen = new Set(),
    assets = {},
    objects = []
  for (const d of fields) {
    const file = files[d][0]
    const raw = await readFile(file.path)
    const digest = createHash('sha256').update(raw).digest('hex')
    if (seen.has(digest)) fail(400, 'Choose distinct original files.')
    seen.add(digest)
    const src = sharp(raw, { limitInputPixels: 48000000, failOn: 'warning' })
    let meta
    try {
      meta = await src.metadata()
    } catch {
      fail(400, d + ' image is invalid or larger than 48 megapixels.')
    }
    const ext = { jpeg: 'jpg', png: 'png', webp: 'webp' }[meta.format]
    if (!ext || meta.pages > 1 || file.mimetype !== 'image/' + meta.format)
      fail(400, 'Use still JPG, PNG or WebP images with matching file types.')
    let { width, height } = meta
    if (meta.orientation >= 5) [width, height] = [height, width]
    if (!meetsMinimum(d, width, height))
      fail(400, d + ' is ' + width + ' × ' + height + '. Choose ' + requirements[d] + '.')
    const key = d + '/' + id + '.' + ext,
      thumb = 'thumbnails/' + id + '-' + d + '.webp'
    let preview
    try {
      preview = await src
        .rotate()
        .resize({
          width: d === 'desktop' ? 1800 : d === 'mobile' ? 760 : d === 'dp' ? 640 : 1270,
          withoutEnlargement: true,
        })
        .webp({ quality: 94, smartSubsample: true })
        .toBuffer()
    } catch {
      fail(400, 'Could not decode the complete ' + d + ' file.')
    }
    objects.push(
      { key, body: raw, type: 'image/' + meta.format },
      { key: thumb, body: preview, type: 'image/webp' },
    )
    assets[d] = { key, thumb, width, height, bytes: raw.length, ext }
  }
  return { assets, objects }
}
