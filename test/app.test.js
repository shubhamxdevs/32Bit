import sharp from 'sharp'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { openDb } from '../server/db.js'
import { createApp } from '../server/app.js'
import { cycle, limits, devices } from '../server/common.js'
import { hashPassword } from '../server/password.js'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
const headers = { 'X-32Bit': '1', origin: 'https://gallery.test' }
test('UTC billing boundaries including short month', () => {
  assert.equal(cycle(31, new Date('2026-02-27Z')), '2026-01-31')
  assert.equal(cycle(31, new Date('2026-02-28Z')), '2026-02-28')
})
test('PostgreSQL integration with simulated private storage', async (t) => {
  const db = await openDb({})
  t.after(() => db.close())
  const objs = new Map()
  let throws = false,
    delFail = false
  const store = {
    async get(k) {
      return objs.get(k)
    },
    async put(k, b) {
      if (throws && k.startsWith('laptop')) throw Error('Simulated outage')
      objs.set(k, b)
    },
    async del(k) {
      if (delFail) throw Error('offline')
      objs.delete(k)
    },
  }
  const password = randomUUID(),
    email = 'owner@32bit.test'
  const caps = { ...limits }
  const app = await createApp(db, store, {
    origin: headers.origin,
    secure: false,
    adminEmail: email,
    adminHash: await hashPassword(password),
    local: true,
    caps,
    day: 1,
    paused: false,
  })
  const owner = request.agent(app),
    guest = request(app),
    member = request.agent(app)
  const base = '/api/admin/sets'
  const upload = (keys = devices, useWrong = false) => {
    let r = owner
      .post(base)
      .set(headers)
      .field('title', 'Drive')
      .field('category', 'Cars')
      .field('color', 'Blue')
      .field('mood', 'Dark')
      .field('position', 'Right')
      .field('tags', 'jdm')
    for (const d of keys)
      r = r.attach(
        d,
        'server/samples/gear-' +
          (d === 'extra' || (useWrong && d === 'mobile') ? 'desktop' : d) +
          (d === 'dp' ? '.png' : '.jpg'),
      )
    return r
  }
  await t.test('catalog and 20 native downloads, guest ZIP', async () => {
    const { body } = await guest.get('/api/catalog').expect(200)
    assert.equal(body.length, 5)
    const visitor = request(
      await createApp(db, store, {
        origin: headers.origin,
        secure: false,
        local: true,
        caps,
        day: 1,
        paused: false,
      }),
    )
    for (const s of body)
      for (const d of devices) {
        const out = await visitor
          .post('/api/download/' + s.id + '/' + d)
          .set(headers)
          .expect(200)
        const dimensions = await sharp(out.body).metadata()
        assert.deepEqual(
          [dimensions.width, dimensions.height],
          { desktop: [1920, 1080], laptop: [1920, 1200], mobile: [1080, 2400], dp: [1254, 1254] }[
            d
          ],
        )
        assert.equal(s.assets[d].bytes, out.body.length)
        const preview = await guest.get('/api/original/' + s.id + '/' + d).expect(200)
        assert.deepEqual(preview.body, out.body)
        assert.deepEqual(
          out.body,
          await fs.readFile('server/samples/' + s.id + '-' + d + (d === 'dp' ? '.png' : '.jpg')),
        )
      }
    const zip = await guest
      .post('/api/download/ronin/all')
      .set(headers)
      .buffer(true)
      .parse((res, cb) => {
        let b = []
        res.on('data', (c) => b.push(c))
        res.on('end', () => cb(null, Buffer.concat(b)))
      })
      .expect(200)
    assert.equal(zip.body.readUInt16LE(zip.body.length - 12), 4)
  })
  await t.test('reject cross-origin, reserve owner, block members from uploads', async () => {
    await guest.post('/api/auth/signup').send({ email, password }).expect(403)
    await guest.post('/api/auth/signup').set(headers).send({ email, password }).expect(409)
    await member
      .post('/api/auth/signup')
      .set(headers)
      .send({ email: 'member@example.com', password })
      .expect(200)
    await member.post(base).set(headers).expect(403)
    await owner.post('/api/auth/login').set(headers).send({ email, password }).expect(200)
  })
  await t.test('one, two, three, repeated, invalid and extra files stay unpublished', async () => {
    for (const d of [
      ['desktop'],
      ['desktop', 'mobile'],
      ['desktop', 'laptop', 'mobile'],
      ['desktop', 'desktop'],
      [...devices, 'extra'],
    ])
      await upload(d).expect(400)
    await upload(devices, true).expect(400)
    await owner
      .post(base)
      .set(headers)
      .field('title', 'Example')
      .field('mood', 'Dark')
      .field('category', 'Art')
      .field('color', 'Red')
      .field('position', 'Center')
      .attach('desktop', Buffer.from('bad'), 'fake.jpg')
      .attach('laptop', 'server/samples/gear-laptop.jpg')
      .attach('mobile', 'server/samples/gear-mobile.jpg')
      .attach('dp', 'server/samples/gear-dp.png')
      .expect(400)
    assert.equal(objs.size, 0)
  })
  await t.test('storage cap enforced and remote failure rolls back', async () => {
    caps.bytes = 1
    await upload().expect(429)
    caps.bytes = limits.bytes
    throws = true
    await upload().expect(503)
    throws = false
    assert.equal(objs.size, 0)
    assert.equal((await guest.get('/api/catalog')).body.length, 5)
  })
  let id
  await t.test('complete set creates 8 objects, preview, edit, feature, pause, quota', async () => {
    id = (await upload().expect(201)).body.id
    assert.equal(objs.size, 8)
    const preview = await guest.get('/api/original/' + id + '/mobile').expect(200)
    assert.deepEqual(preview.body, await fs.readFile('server/samples/gear-mobile.jpg'))
    await guest
      .get('/api/previews/' + id + '/mobile')
      .expect(200)
      .expect('Content-Type', /webp/)
    await owner
      .patch(base + '/' + id)
      .set(headers)
      .send({ title: 'New', category: 'Cars', color: 'Blue', position: 'Left', mood: 'Dark' })
      .expect(200)
    await owner
      .put('/api/admin/feature/' + id)
      .set(headers)
      .expect(200)
    assert.equal((await guest.get('/api/catalog')).body[0].featured, true)
    await owner.put('/api/admin/pause').set(headers).send({ paused: true }).expect(200)
    await guest.get('/api/previews/' + id + '/mobile').expect(503)
    await owner.put('/api/admin/pause').set(headers).send({ paused: false }).expect(200)
    caps.reads = 1
    await guest.get('/api/previews/' + id + '/laptop').expect(429)
    caps.reads = limits.reads
  })
  await t.test('like saves set, guest separation, history, retry delete, logout', async () => {
    await member
      .put('/api/likes/' + id)
      .set(headers)
      .send({ folder: 'Dream cars' })
      .expect(200)
    await member
      .post('/api/download/' + id + '/mobile')
      .set(headers)
      .expect(200)
    const me = (await member.get('/api/me')).body
    assert.equal(me.likes[0].folder, 'Dream cars')
    assert.equal(me.history[0].device, 'mobile')
    assert.equal((await guest.get('/api/me')).body.likes.length, 0)
    delFail = true
    assert.equal((await owner.delete(base + '/' + id).set(headers)).body.pending, true)
    assert.equal((await member.get('/api/me')).body.likes.length, 0)
    delFail = false
    await owner.post('/api/admin/retry').set(headers).expect(200)
    assert.equal(objs.size, 0)
    await owner.post('/api/auth/logout').set(headers).expect(200)
    await owner.get('/api/admin/usage').expect(403)
  })
})

test('production refuses an unconfigured start', async () => {
  const { spawnSync } = await import('node:child_process')
  const child = spawnSync(process.execPath, ['server/index.js'], {
    env: { ...process.env, ADMIN_PASSWORD_HASH: '', DATABASE_URL: '', R2_ACCESS_KEY_ID: '' },
    encoding: 'utf8',
    timeout: 12000,
  })
  assert.notEqual(child.status, 0)
  assert.match(child.stderr, /Missing settings/)
})
