import { phoneCrop, phoneFits } from '../shared.js'
import sharp from 'sharp'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import { z } from 'zod'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import yazl from 'yazl'
import { one } from './db.js'
import { devices, fail } from './common.js'
import { prepareSet } from './images.js'
import { metering } from './storage.js'
import { hashPassword, verify } from './password.js'

const email = z.string().trim().email().max(254).toLowerCase()
const authFields = z.object({
  email,
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
})
const word = z.string().trim().min(1).max(32)
const details = z.object({
  title: z.string().trim().min(1).max(70),
  category: word,
  color: word,
  position: z.enum(['Left', 'Center', 'Right']),
  mood: word,
  tags: z.string().trim().max(260).default(''),
})
const digest = (s) => createHash('sha256').update(s).digest('hex')
const limiter = (limit, windowMs = 60000) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  })
const requireUser = (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: 'Sign in to continue.' })
const admin = (req, res, next) =>
  req.user?.admin ? next() : res.status(403).json({ error: 'Administrator access required.' })
const loadSet = async (db, id) => {
  const row = await one(db, 'SELECT * FROM wall24.sets WHERE id=$1', [id])
  if (!row) fail(404, 'Set no longer available.')
  return row
}
const asPublic = (row) => {
  const assets = {}
  for (const d of devices) {
    if (!row.assets[d]) continue
    const { key, thumb, ...props } = row.assets[d]
    assets[d] = { ...props, thumb: row.sample ? thumb : '/api/previews/' + row.id + '/' + d }
  }
  return { ...row, assets, hero: row.hero || assets.desktop.thumb }
}
// Sessions contain only random values. Changing the admin hash invalidates owner sessions.
const tokens = () => randomBytes(32).toString('hex')
export async function createApp(db, store, config) {
  const app = express(),
    router = express.Router()
  const { origin, secure, adminEmail, adminHash } = config
  const meter = metering(db, store, config)
  const ignored = await hashPassword(tokens())
  const sessionId = (token, owner) => digest(owner ? token + ':' + adminHash : token)
  if (adminEmail) {
    const account = await one(db, 'SELECT hash FROM wall24.users WHERE email=$1', [adminEmail])
    if (account && account.hash !== '!admin')
      throw Error('Admin email already registered as a member. Choose a separate admin email.')
    await db.query(
      "INSERT INTO wall24.users(id,email,hash) VALUES($1,$2,'!admin') ON CONFLICT(email) DO NOTHING",
      [randomUUID(), adminEmail],
    )
  }
  const maintenance = async () => {
    await meter.cleanup()
    await db.query('DELETE FROM wall24.sessions WHERE expires<=now()')
  }
  await maintenance()
  app.locals.maintenance = maintenance
  app.disable('x-powered-by')
  app.set('trust proxy', config.hops || false)
  app.use(
    helmet({
      strictTransportSecurity: secure ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          'upgrade-insecure-requests': secure ? [] : null,
          'img-src': ["'self'", 'data:', 'blob:'],
        },
      },
    }),
  )
  app.get('/healthz', (req, res) => res.json({ ok: true }))
  app.use('/api', router)
  router.use(
    (req, res, next) => {
      res.set('Cache-Control', 'private, no-store')
      if (!['GET', 'HEAD'].includes(req.method)) {
        if (
          (req.get('X-32Bit') !== '1' && req.get('X-24BIT') !== '1') ||
          (origin && req.get('origin') !== origin) ||
          req.get('sec-fetch-site') === 'cross-site'
        )
          return res.status(403).json({ error: 'Invalid request origin. Check APP_ORIGIN.' })
      }
      next()
    },
    express.json({ limit: '12kb' }),
  )
  router.get('/previews/:id/:device', limiter(200), async (req, res) => {
    const { id, device } = req.params
    if (!devices.includes(device)) fail(404, 'Unknown preview.')
    const row = await loadSet(db, id)
    if (!row.assets[device]) fail(404, 'This format has not been added yet.')
    if (row.sample) fail(404, 'Use the static preview.')
    await meter.reserve({ reads: 1 })
    const buf = await store.get(row.assets[device].thumb)
    res.type('webp').set('Cache-Control', 'private, max-age=86400, immutable').send(buf)
  })
  const cookie = secure ? '__Host-24bit' : 'bit24'
  const flags = { httpOnly: true, path: '/', sameSite: 'lax', secure }
  router.use(limiter(150), async (req, res, next) => {
    const value = (req.headers.cookie || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(cookie + '='))
      ?.split('=')[1]
    if (value) {
      req.sid = sessionId(value, false)
      const row = await one(
        db,
        'SELECT u.id,u.email,u.hash,s.token FROM wall24.users u JOIN wall24.sessions s ON u.id=s.uid WHERE s.token IN ($1,$2) AND s.expires>now()',
        [req.sid, sessionId(value, true)],
      )
      if (row) {
        req.sid = row.token
        const owner =
          row.hash === '!admin' && row.email === adminEmail && row.token === sessionId(value, true)
        if (owner || row.hash !== '!admin')
          req.user = { id: row.id, email: row.email, admin: owner }
      }
    }
    next()
  })
  router.get('/catalog', async (req, res) => {
    const list = (await db.query('SELECT * FROM wall24.sets ORDER BY created DESC,id')).rows
    res.json(list.map(asPublic))
  })
  router.get('/me', async (req, res) => {
    const user = req.user
    const likes = user
      ? (
          await db.query('SELECT sid,folder FROM wall24.likes WHERE uid=$1 ORDER BY created DESC', [
            user.id,
          ])
        ).rows
      : []
    const history = user
      ? (
          await db.query(
            'SELECT sid,device,created FROM wall24.history WHERE uid=$1 ORDER BY created DESC LIMIT 200',
            [user.id],
          )
        ).rows
      : []
    res.json({ user: user || null, likes, history })
  })
  const loginLimit = limiter(16, 15 * 60 * 1000)
  let authenticating = 0
  router.post('/auth/:action', loginLimit, async (req, res) => {
    const { action } = req.params
    if (action === 'logout') {
      if (req.sid) await db.query('DELETE FROM wall24.sessions WHERE token=$1', [req.sid])
      return res.clearCookie(cookie, flags).json({ ok: true })
    }
    if (!['signup', 'login'].includes(action)) fail(404, 'Unknown action.')
    if (authenticating >= 3) fail(503, 'Login busy. Please retry shortly.')
    authenticating++
    try {
      const fields = authFields.parse(req.body)
      const isAdmin = fields.email === adminEmail
      let account = await one(db, 'SELECT * FROM wall24.users WHERE email=$1', [fields.email])
      if (action === 'signup') {
        if (isAdmin || account) fail(409, 'That email is unavailable. Try signing in.')
        const hash = await hashPassword(fields.password)
        account = await one(
          db,
          'INSERT INTO wall24.users(id,email,hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *',
          [randomUUID(), fields.email, hash],
        )
        if (!account) fail(409, 'That email is unavailable.')
      } else {
        const valid = await verify(
          fields.password,
          isAdmin ? adminHash : account?.hash === '!admin' ? ignored : account?.hash || ignored,
        )
        if (!account || !valid) fail(401, 'Email or password is incorrect.')
      }
      const token = tokens()
      const ttl = isAdmin ? 12 : 24 * 30
      await db.transaction(async (c) => {
        if (req.sid) await c.query('DELETE FROM wall24.sessions WHERE token=$1', [req.sid])
        await c.query(
          "INSERT INTO wall24.sessions(token,uid,expires) VALUES($1,$2,now()+$3::int*interval '1 hour')",
          [sessionId(token, isAdmin), account.id, ttl],
        )
      })
      res.cookie(cookie, token, { ...flags, maxAge: ttl * 3600000 }).json({ ok: true })
    } finally {
      authenticating--
    }
  })
  router.put('/likes/:id', requireUser, async (req, res) => {
    const folder = z
      .string()
      .trim()
      .max(40)
      .parse(req.body.folder || '')
    await loadSet(db, req.params.id)
    await db.query(
      'INSERT INTO wall24.likes(uid,sid,folder) VALUES($1,$2,$3) ON CONFLICT(uid,sid) DO UPDATE SET folder=EXCLUDED.folder',
      [req.user.id, req.params.id, folder],
    )
    res.json({ ok: true })
  })
  router.delete('/likes/:id', requireUser, async (req, res) => {
    await db.query('DELETE FROM wall24.likes WHERE uid=$1 AND sid=$2', [req.user.id, req.params.id])
    res.json({ ok: true })
  })
  router.delete('/history', requireUser, async (req, res) => {
    await db.query('DELETE FROM wall24.history WHERE uid=$1', [req.user.id])
    res.json({ ok: true })
  })
  let downloads = 0,
    downloadBytes = 0
  // Detail views always read the original. They count toward the same usage
  // guardrails as a download without modifying download history.
  router.get('/original/:id/:device', limiter(60), (req, res) => sendFiles(req, res, true))
  router.post('/download/:id/:device', limiter(20), (req, res) => sendFiles(req, res, false))
  async function sendFiles(req, res, inline) {
    const { id, device } = req.params
    if (![...devices, 'all'].includes(device)) fail(404, 'Unknown format.')
    const set = await loadSet(db, id)
    if (inline && device === 'all') fail(404, 'Unknown preview.')
    const fit = req.query.fit
    if (
      fit !== undefined &&
      (device !== 'mobile' || typeof fit !== 'string' || !Object.hasOwn(phoneFits, fit))
    )
      fail(400, 'Unsupported phone format.')
    const crop = phoneCrop(set.assets.mobile, fit)
    if (device !== 'all' && !set.assets[device]) fail(404, 'This format has not been added yet.')
    const list = device === 'all' ? devices.filter((d) => set.assets[d]) : [device]
    const size = list.reduce((n, d) => n + set.assets[d].bytes, 0)
    if (downloads >= 5 || downloadBytes + size > 120000000)
      fail(503, 'Download slots busy. Please retry shortly.')
    downloads++
    downloadBytes += size
    let done = false
    const release = () => {
      if (!done) {
        downloads--
        downloadBytes -= size
        done = true
      }
    }
    res.once('close', release)
    res.once('finish', release)
    try {
      if (!set.sample) await meter.reserve({ reads: list.length })
      const parts = []
      for (const d of list) {
        const a = set.assets[d]
        const data = set.sample
          ? await fs.readFile(new URL('./samples/' + a.key, import.meta.url))
          : await store.get(a.key)
        if (data.length !== a.bytes)
          fail(503, 'The stored original is incomplete. Download cancelled.')
        if (crop) {
          const fitted = await sharp(data, { limitInputPixels: 48000000 })
            .rotate()
            .extract(crop)
            .png({ compressionLevel: 4 })
            .toBuffer()
          parts.push({
            name: '32 Bit-' + id + '-' + crop.width + 'x' + crop.height + '.png',
            data: fitted,
          })
        } else parts.push({ name: '32 Bit-' + id + '-' + d + '.' + a.ext, data })
      }
      if (inline) {
        const part = parts[0]
        return res
          .type(part.name.split('.').pop())
          .set('Cache-Control', 'private, max-age=86400, no-transform')
          .send(part.data)
      }
      await db.transaction(async (c) => {
        await c.query('UPDATE wall24.sets SET downloads=downloads+1 WHERE id=$1', [id])
        if (req.user)
          await c.query(
            'INSERT INTO wall24.history(uid,sid,device) VALUES($1,$2,$3) ON CONFLICT(uid,sid,device) DO UPDATE SET created=now()',
            [req.user.id, id, device],
          )
      })
      if (device !== 'all') return res.attachment(parts[0].name).send(parts[0].data)
      const zip = new yazl.ZipFile()
      for (const p of parts) zip.addBuffer(p.data, p.name, { compress: false })
      res.attachment('32 Bit-' + id + '.zip')
      zip.outputStream.on('error', () => res.destroy()).pipe(res)
      zip.end()
    } catch (err) {
      release()
      throw err
    }
  }
  router.use('/admin', admin)
  router.get('/admin/usage', async (req, res) =>
    res.json({ ...(await meter.stats()), local: config.local }),
  )
  router.put('/admin/pause', async (req, res) => {
    const value = z.boolean().parse(req.body.paused)
    await db.query('UPDATE wall24.config SET paused=$1 WHERE id=1', [value])
    res.json(await meter.stats())
  })
  router.post('/admin/retry', async (req, res) => {
    await meter.cleanup()
    res.json({ ok: true })
  })
  let uploading = false
  const uploadLimit = limiter(10)
  router.post('/admin/sets', uploadLimit, (req, res) => publish(req, res, null))
  router.post('/admin/sets/:id/dp', uploadLimit, (req, res) => publish(req, res, req.params.id))
  async function publish(req, res, existingId) {
    const fields = existingId ? ['dp'] : devices
    if (existingId) {
      const old = await loadSet(db, existingId)
      if (!old.legacy_trio || old.sample) fail(409, 'This set already has a profile picture.')
    }
    if (uploading) fail(409, 'An upload is in progress.')
    uploading = true
    let dir
    const id = randomUUID()
    try {
      dir = await fs.mkdtemp(path.join(os.tmpdir(), '32 Bit-'))
      const parser = multer({
        dest: dir,
        limits: { files: fields.length, fileSize: 30000000, fields: 6, parts: 12, fieldSize: 2048 },
      }).fields(fields.map((name) => ({ name, maxCount: 1 })))
      await new Promise((resolve, reject) => parser(req, res, (e) => (e ? reject(e) : resolve())))
      if (!req.files) fail(400, 'Submit one file for each device.')
      const m = existingId ? null : details.parse(req.body)
      const { assets, objects } = await prepareSet(id, req.files, fields)
      await meter.reserve({
        id,
        keys: objects.map((o) => o.key),
        bytes: objects.reduce((n, o) => n + o.body.length, 0),
        writes: objects.length,
      })
      try {
        for (const o of objects) await store.put(o.key, o.body, o.type)
        await db.transaction(async (c) => {
          if (existingId) {
            // Merge the two staged object keys into the original set's storage ledger.
            const updated = await one(
              c,
              `UPDATE wall24.sets SET assets=assets || $2::jsonb,legacy_trio=false
              WHERE id=$1 AND legacy_trio AND NOT sample RETURNING id`,
              [existingId, JSON.stringify(assets)],
            )
            if (!updated) fail(409, 'The set changed. Reload Studio.')
            const job = await one(
              c,
              "DELETE FROM wall24.storage WHERE id=$1 AND state='staging' RETURNING keys,bytes",
              [id],
            )
            if (!job) fail(409, 'Upload expired. Try again.')
            const live = await one(
              c,
              "UPDATE wall24.storage SET keys=keys || $2::jsonb,bytes=bytes+$3::bigint,changed=now() WHERE id=$1 AND state='live' RETURNING id",
              [existingId, JSON.stringify(job.keys), job.bytes],
            )
            if (!live) fail(409, 'Original storage record missing.')
            return
          }
          const job = await one(
            c,
            "UPDATE wall24.storage SET state='live',changed=now() WHERE id=$1 AND state='staging' RETURNING id",
            [id],
          )
          if (!job) fail(409, 'Upload expired. Try again.')
          await c.query(
            'INSERT INTO wall24.sets(id,title,category,color,mood,position,tags,assets) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [id, m.title, m.category, m.color, m.mood, m.position, m.tags, JSON.stringify(assets)],
          )
        })
      } catch (err) {
        await db.query(
          "UPDATE wall24.storage SET state='deleting' WHERE id=$1 AND state='staging'",
          [id],
        )
        await meter.remove(id)
        throw err
      }
      res.status(201).json({ id: existingId || id })
    } finally {
      uploading = false
      if (dir) await fs.rm(dir, { recursive: true, force: true })
    }
  }
  router.patch('/admin/sets/:id', async (req, res) => {
    const m = details.parse(req.body)
    const row = await one(
      db,
      'UPDATE wall24.sets SET title=$1,category=$2,color=$3,mood=$4,position=$5,tags=$6 WHERE id=$7 RETURNING id',
      [m.title, m.category, m.color, m.mood, m.position, m.tags, req.params.id],
    )
    if (!row) fail(404, 'Set missing.')
    res.json(row)
  })
  router.put('/admin/feature/:id', async (req, res) => {
    await db.transaction(async (c) => {
      await one(c, 'SELECT id FROM wall24.config WHERE id=1 FOR UPDATE')
      await loadSet(c, req.params.id)
      await c.query('UPDATE wall24.sets SET featured=(id=$1)', [req.params.id])
    })
    res.json({ ok: true })
  })
  router.delete('/admin/sets/:id', async (req, res) => {
    const id = req.params.id
    await db.transaction(async (c) => {
      await loadSet(c, id)
      await c.query('DELETE FROM wall24.sets WHERE id=$1', [id])
      await c.query("UPDATE wall24.storage SET state='deleting',changed=now() WHERE id=$1", [id])
    })
    res.json({ pending: !(await meter.remove(id)) })
  })
  router.use((req, res) => res.status(404).json({ error: 'Not found.' }))
  app.use(express.static('dist', { index: false }))
  app.get('/', (req, res) => res.sendFile(path.resolve('dist/index.html')))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message })
    if (err instanceof multer.MulterError)
      return res
        .status(400)
        .json({ error: 'Choose exactly one file per format. Maximum 30 MB each.' })
    if (err.publicStatus) return res.status(err.publicStatus).json({ error: err.message })
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')
      return res.status(400).json({ error: 'Invalid request.' })
    console.error('Request failed', err.name, err.code || '')
    res.status(503).json({ error: 'Storage or database unavailable. Please try again.' })
  })
  return app
}
