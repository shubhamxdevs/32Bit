import dotenv from 'dotenv'
import path from 'node:path'
import fs from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { openDb } from './db.js'
import { createApp } from './app.js'
import { hashPassword } from './password.js'
import { makeStore } from './storage.js'
import { limits } from './common.js'
dotenv.config({ quiet: true })
const env = process.env,
  dev = process.argv.includes('--dev')
const local =
  dev &&
  ![
    env.DATABASE_URL,
    env.R2_ACCESS_KEY_ID,
    env.R2_SECRET_ACCESS_KEY,
    env.R2_ACCOUNT_ID,
    env.R2_ENDPOINT,
  ].some(Boolean)
const required = [
  'DATABASE_URL',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD_HASH',
]
if (!env.R2_ENDPOINT) required.push('R2_ACCOUNT_ID')
if (!dev) required.push('APP_ORIGIN')
const missing = required.filter((k) => !env[k]?.trim())
if (!local && missing.length)
  throw Error(
    'Missing settings: ' + missing.join(', ') + '. See .env.example. Local demo needs no .env.',
  )
const port = Number(
  process.argv.includes('--port')
    ? process.argv[process.argv.indexOf('--port') + 1]
    : env.PORT || 5173,
)
const origin = dev ? null : env.APP_ORIGIN.replace(/\/$/, '')
if (!dev && (!origin.startsWith('https://') || new URL(origin).origin !== origin))
  throw Error('Use your HTTPS site origin as APP_ORIGIN')
let adminEmail = env.ADMIN_EMAIL?.trim().toLowerCase(),
  adminHash = env.ADMIN_PASSWORD_HASH
if (local) {
  await fs.mkdir('.local', { recursive: true })
  if (!adminHash) {
    const password = randomBytes(12).toString('hex')
    adminEmail = 'admin@24bit.test'
    adminHash = await hashPassword(password)
    console.log('Local demo admin only:', adminEmail, 'Password for this run:', password)
  }
}
if (
  !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail || '') ||
  !/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(adminHash)
)
  throw Error('Check ADMIN_EMAIL and run npm run admin:hash')
function number(key, fallback, min, max) {
  const n = Number(env[key] || fallback)
  if (!Number.isSafeInteger(n) || n < min || n > max) throw Error('Invalid ' + key)
  return n
}
const caps = Object.fromEntries(
  Object.entries(limits).map(([k, max]) => [k, number('R2_MAX_' + k.toUpperCase(), max, 0, max)]),
)
const config = {
  origin,
  secure: !dev,
  adminEmail,
  adminHash,
  local,
  hops: number('TRUST_PROXY_HOPS', 0, 0, 8),
  caps,
  day: number('BILLING_DAY', 1, 1, 31),
  paused: env.R2_PAUSED === 'true',
}
try {
  const store = makeStore(env, path.resolve('.local/objects'))
  const db = await openDb({ url: env.DATABASE_URL, path: path.resolve('.local/db') })
  const app = await createApp(db, store, config)
  const job = setInterval(
    () => app.locals.maintenance().catch(() => console.warn('Cleanup will retry.')),
    3600000,
  )
  const server = app.listen(port, dev ? '127.0.0.1' : '0.0.0.0', () =>
    console.log(
      '32 Bit',
      local ? 'Local demo' : 'Postgres / R2',
      dev ? 'http://localhost:' + port : origin,
    ),
  )
  function stop() {
    clearInterval(job)
    server.close(() => db.close().then(() => process.exit(0)))
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
} catch (e) {
  console.error(
    'Cannot start 32 Bit:',
    e.code || e.name,
    e.message.startsWith('Admin email') || e.message.startsWith('Check R2')
      ? e.message
      : 'Check database access, TLS, schema permissions and storage configuration.',
  )
  if (local) console.error(e.message)
  process.exit(1)
}
