import { randomUUID } from 'node:crypto'
import { hashPassword } from '../server/password.js'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import request from 'supertest'
import { createApp } from '../server/app.js'
import { openDb, one } from '../server/db.js'
import { phoneCrop, meetsMinimum } from '../shared.js'
import { limits } from '../server/common.js'
test('HD quality thresholds allow the supplied reference sizes but block tiny crops', () => {
  assert.equal(meetsMinimum('dp', 1024, 1024), true)
  assert.equal(meetsMinimum('dp', 1024, 1025), false)
  assert.equal(meetsMinimum('dp', 900, 900), false)
  assert.equal(meetsMinimum('desktop', 1672, 941), true)
  assert.equal(meetsMinimum('mobile', 841, 1870), true)
  assert.equal(meetsMinimum('mobile', 387, 817), false)
  assert.equal(meetsMinimum('mobile', 441, 931), false)
  assert.equal(meetsMinimum('laptop', 1312, 820), false)
  assert.equal(meetsMinimum('mobile', 1920, 1080), false)
})
test('existing catalog upgrade and native originals', async (t) => {
  const folder = await mkdtemp(path.join(os.tmpdir(), '24bit-hd-'))
  let db = await openDb({ path: folder })
  t.after(async () => {
    await db.close()
    await rm(folder, { recursive: true, force: true })
  })
  await db.query("INSERT INTO wall24.users VALUES ('tester','member@example.com','dummy',now())")
  await db.query("INSERT INTO wall24.likes(uid,sid) VALUES('tester','ronin')")
  await db.query("DELETE FROM wall24.sets WHERE id='gear'")
  await db.query(
    "UPDATE wall24.sets SET title='Custom title',downloads=42,assets=jsonb_set(assets,'{mobile,width}','387') WHERE id='ronin'",
  )
  await db.query(
    "INSERT INTO wall24.sets(id,title,category,mood,color,position,tags,assets) SELECT 'custom',title,category,mood,color,position,tags,assets FROM wall24.sets WHERE id='ronin'",
  )
  await db.query('ALTER TABLE wall24.sets DROP CONSTRAINT set_formats, DROP COLUMN legacy_trio')
  await db.query("UPDATE wall24.sets SET assets=assets-'dp'")
  await db.query(
    "ALTER TABLE wall24.sets ADD CONSTRAINT sets_assets_check CHECK ((assets - ARRAY['desktop','laptop','mobile'])='{}'::jsonb)",
  )
  await db.query("INSERT INTO wall24.storage(id,keys,bytes,state) VALUES ('custom','[]',1,'live')")
  await db.close()
  db = await openDb({ path: folder })
  const row = await one(
    db,
    "SELECT s.* FROM wall24.sets s JOIN wall24.likes l ON l.sid=s.id WHERE s.id='ronin' AND l.uid='tester'",
  )
  assert.equal(row.title, 'Custom title')
  assert.equal(row.downloads, 42)
  assert.equal(row.assets.mobile.width, 1080)
  assert.equal(
    (await one(db, "SELECT assets FROM wall24.sets WHERE id='custom'")).assets.mobile.width,
    387,
  )
  assert.equal(await one(db, "SELECT id FROM wall24.sets WHERE id='gear'"), undefined)
  assert.equal(row.assets.dp.width, 1254)
  assert.equal(
    (await one(db, "SELECT legacy_trio FROM wall24.sets WHERE id='custom'")).legacy_trio,
    true,
  )
  const objects = new Map(),
    password = randomUUID(),
    email = 'owner@24bit.test'
  const app = await createApp(
    db,
    {
      async put(k, b) {
        objects.set(k, b)
      },
      async get(k) {
        return objects.get(k)
      },
      async del(k) {
        objects.delete(k)
      },
    },
    {
      adminHash: await hashPassword(password),
      adminEmail: email,
      local: true,
      secure: false,
      caps: limits,
      day: 1,
      paused: false,
    },
  )
  const guest = request(app)
  const owner = request.agent(app),
    route = '/api/admin/sets/custom/dp'
  await guest.get('/api/original/custom/dp').expect(404)
  await guest.post(route).set('X-24BIT', '1').expect(403)
  await owner.post('/api/auth/login').set('X-24BIT', '1').send({ email, password }).expect(200)
  await owner
    .post(route)
    .set('X-24BIT', '1')
    .attach('dp', 'server/samples/ronin-mobile.jpg')
    .expect(400)
  await owner
    .post(route)
    .set('X-24BIT', '1')
    .attach('dp', 'server/samples/ronin-dp.png')
    .expect(201)
  assert.equal(objects.size, 2)
  assert.equal((await one(db, "SELECT keys FROM wall24.storage WHERE id='custom'")).keys.length, 2)
  assert.equal(
    (await one(db, "SELECT assets FROM wall24.sets WHERE id='custom'")).assets.mobile.width,
    387,
  )
  assert.deepEqual(
    (await guest.get('/api/original/custom/dp').expect(200)).body,
    await readFile('server/samples/ronin-dp.png'),
  )
  await owner.post(route).set('X-24BIT', '1').expect(409)
  const original = await guest.get('/api/original/ronin/mobile').expect(200)
  assert.deepEqual(original.body, await readFile('server/samples/ronin-mobile.jpg'))
  assert.equal((await one(db, "SELECT downloads FROM wall24.sets WHERE id='ronin'")).downloads, 42)
  for (const [fit, h] of [
    ['19.5-9', 2340],
    ['18-9', 2160],
    ['16-9', 1920],
    ['20-9', 2400],
  ]) {
    const r = await guest
      .post('/api/download/ronin/mobile?fit=' + fit)
      .set('X-24BIT', '1')
      .expect(200)
    const meta = await sharp(r.body).metadata()
    assert.equal(meta.width, 1080)
    assert.equal(meta.height, h)
    if (h === 2400) assert.deepEqual(r.body, original.body)
    else {
      const roi = phoneCrop(row.assets.mobile, fit)
      assert.deepEqual(
        await sharp(r.body).raw().toBuffer(),
        await sharp(original.body).extract(roi).raw().toBuffer(),
      )
    }
  }
  await guest.post('/api/download/ronin/mobile?fit=bad').set('X-24BIT', '1').expect(400)
  await guest.post('/api/download/ronin/laptop?fit=16-9').set('X-24BIT', '1').expect(400)
})
