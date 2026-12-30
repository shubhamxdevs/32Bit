import dotenv from 'dotenv'
import { randomUUID } from 'node:crypto'
import { makeStore } from './storage.js'
import pg from 'pg'
dotenv.config({ quiet: true })
async function check() {
  const env = process.env
  if (
    !env.DATABASE_URL ||
    !env.R2_ACCESS_KEY_ID ||
    !env.R2_SECRET_ACCESS_KEY ||
    !env.R2_BUCKET_NAME ||
    !(env.R2_ENDPOINT || env.R2_ACCOUNT_ID)
  )
    throw Error('Complete the Neon and R2 settings in .env first.')
  if (env.R2_PAUSED === 'true') throw Error('R2_PAUSED is true. No test performed.')
  const url = new URL(env.DATABASE_URL)
  url.searchParams.set('sslmode', 'verify-full')
  const db = new pg.Client({
    connectionString: url.href,
    connectionTimeoutMillis: 15000,
    query_timeout: 10000,
  })
  db.on('error', (e) => console.error('Database connection ended:', e.code || e.name))
  try {
    await db.connect()
    await db.query('SELECT 1')
    console.log('Neon connection OK')
  } finally {
    await db.end().catch(() => {})
  }
  const s = makeStore(env)
  const key = 'healthchecks/' + randomUUID() + '.txt'
  let wrote = false
  try {
    await s.put(key, Buffer.from('32 Bit'), 'text/plain')
    wrote = true
    const result = await s.get(key)
    if (result.toString() !== '32 Bit') throw Error('Readback failed')
    console.log('R2 upload and read OK')
  } finally {
    if (wrote) {
      try {
        await s.del(key)
        console.log('Test object removed. R2 delete OK')
      } catch (e) {
        console.warn('Remove test object manually:', key)
        throw e
      }
    }
  }
}
check().catch((e) => {
  console.error(
    'Connection check failed.',
    e.message.startsWith('Complete the') || e.message.startsWith('R2_PAUSED')
      ? e.message
      : e.code || e.name,
    'Check .env, your network and bucket permissions.',
  )
  process.exitCode = 1
})
