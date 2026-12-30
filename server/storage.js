import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3'
import fs from 'node:fs/promises'
import path from 'node:path'
import { one } from './db.js'
import { cycle, fail } from './common.js'
export function makeStore(env, root) {
  if (!env.R2_ACCESS_KEY_ID)
    return {
      async put(key, body) {
        const fp = path.join(root, key)
        await fs.mkdir(path.dirname(fp), { recursive: true })
        await fs.writeFile(fp, body)
      },
      get: (key) => fs.readFile(path.join(root, key)),
      del: (key) => fs.rm(path.join(root, key), { force: true }),
    }
  const endpoint = env.R2_ENDPOINT || 'https://' + env.R2_ACCOUNT_ID + '.r2.cloudflarestorage.com'
  if (
    !/^https:\/\/[a-f0-9]{32}([.](eu|fedramp|us))?\.r2\.cloudflarestorage\.com\/?$/i.test(endpoint)
  )
    throw Error('Check R2_ENDPOINT')
  const s = new S3Client({
    region: env.R2_REGION || 'auto',
    endpoint,
    forcePathStyle: true,
    maxAttempts: 1,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
  })
  const params = (Key) => ({ Bucket: env.R2_BUCKET_NAME, Key })
  const send = (cmd) => s.send(cmd, { abortSignal: AbortSignal.timeout(60000) })
  return {
    put: (key, Body, ContentType) =>
      send(new PutObjectCommand({ ...params(key), Body, ContentType })),
    async get(key) {
      const r = await send(new GetObjectCommand(params(key)))
      return Buffer.from(await r.Body.transformToByteArray())
    },
    del: (key) => send(new DeleteObjectCommand(params(key))),
  }
}
export function metering(db, store, config) {
  const { caps, day, paused } = config
  async function stats(c = db, lock = false) {
    const settings = await one(
      c,
      'SELECT * FROM wall24.config WHERE id=1' + (lock ? ' FOR UPDATE' : ''),
    )
    const period = cycle(day)
    const row = await one(
      c,
      "SELECT coalesce(sum(bytes),0) bytes, count(*) FILTER (WHERE state!='live') pending FROM wall24.storage",
    )
    const counts = await one(c, 'SELECT reads,writes FROM wall24.usage WHERE cycle=$1', [period])
    return {
      period,
      bytes: Number(row.bytes),
      pending: Number(row.pending),
      reads: Number(counts?.reads || 0),
      writes: Number(counts?.writes || 0),
      paused: settings.paused || paused,
      locked: paused,
      caps,
    }
  }
  async function reserve({ id, keys, bytes = 0, reads = 0, writes = 0 }) {
    await db.transaction(async (c) => {
      const now = await stats(c, true)
      if (now.paused) fail(503, 'Cloud storage is paused by the administrator.')
      for (const [k, increment] of Object.entries({ bytes, reads, writes }))
        if (increment && now[k] + increment > caps[k])
          fail(429, 'The gallery has reached its ' + k + ' limit.')
      await c.query(
        'INSERT INTO wall24.usage(cycle,reads,writes) VALUES($1,$2,$3) ON CONFLICT(cycle) DO UPDATE SET reads=wall24.usage.reads+EXCLUDED.reads,writes=wall24.usage.writes+EXCLUDED.writes',
        [now.period, reads, writes],
      )
      if (id)
        await c.query(
          "INSERT INTO wall24.storage(id,keys,bytes,state) VALUES ($1,$2,$3,'staging')",
          [id, JSON.stringify(keys), bytes],
        )
    })
  }
  async function remove(id) {
    const job = await one(db, "SELECT keys FROM wall24.storage WHERE id=$1 AND state='deleting'", [
      id,
    ])
    if (!job) return true
    try {
      for (const key of job.keys) await store.del(key)
      await db.query("DELETE FROM wall24.storage WHERE id=$1 AND state='deleting'", [id])
      return true
    } catch {
      return false
    }
  }
  async function cleanup() {
    const jobs = await db.query(
      "UPDATE wall24.storage SET state='deleting',changed=now() WHERE state='deleting' OR (state='staging' AND changed < now()-interval '1 hour') RETURNING id",
    )
    for (const j of jobs.rows) await remove(j.id)
  }
  return { stats, reserve, remove, cleanup }
}
