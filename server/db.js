import fs from 'node:fs/promises'
import pg from 'pg'

const read = (file) => fs.readFile(new URL(file, import.meta.url), 'utf8')
export async function openDb({ url, path }) {
  let adapter
  if (url) {
    const u = new URL(url)
    if (!['postgres:', 'postgresql:'].includes(u.protocol)) throw Error('Invalid database URL')
    if (!['localhost', '127.0.0.1'].includes(u.hostname))
      u.searchParams.set('sslmode', 'verify-full')
    const pool = new pg.Pool({
      connectionString: u.href,
      max: 6,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      query_timeout: 30000,
    })
    pool.on('error', (e) => console.warn('Idle database connection ended', e.code))
    adapter = {
      query: (sql, args) => pool.query(sql, args),
      close: () => pool.end(),
      async transaction(fn) {
        const c = await pool.connect()
        try {
          await c.query('BEGIN')
          const r = await fn(c)
          await c.query('COMMIT')
          return r
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {})
          throw e
        } finally {
          c.release()
        }
      },
    }
  } else {
    const { PGlite } = await import('@electric-sql/pglite')
    const p = new PGlite(path)
    adapter = { query: p.query.bind(p), transaction: p.transaction.bind(p), close: () => p.close() }
  }
  const sql = await read('./schema.sql')
  const samples = JSON.parse(await read('./seeds.json'))
  await adapter.transaction(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(243001)')
    for (const s of sql.split(';')) if (s.trim()) await c.query(s)
    const {
      rows: [config],
    } = await c.query('SELECT * FROM wall24.config WHERE id=1 FOR UPDATE')
    // Migrate the original three-format constraint once, inside the startup lock.
    // Rows predating this release retain their existing files until the owner adds a DP.
    const migration = await c.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema='wall24' AND table_name='sets' AND column_name='legacy_trio'",
    )
    if (!migration.rows.length) {
      await c.query('ALTER TABLE wall24.sets ADD COLUMN legacy_trio boolean NOT NULL DEFAULT false')
      await c.query("UPDATE wall24.sets SET legacy_trio=true WHERE NOT (assets ? 'dp')")
      await c.query('ALTER TABLE wall24.sets DROP CONSTRAINT IF EXISTS sets_assets_check')
      await c.query(`ALTER TABLE wall24.sets ADD CONSTRAINT set_formats CHECK (
        jsonb_typeof(assets)='object' AND assets ?& ARRAY['desktop','laptop','mobile']
        AND jsonb_typeof(assets->'desktop')='object' AND jsonb_typeof(assets->'laptop')='object'
        AND jsonb_typeof(assets->'mobile')='object'
        AND (assets - ARRAY['desktop','laptop','mobile','dp'])='{}'::jsonb
        AND ((legacy_trio AND NOT (assets ? 'dp')) OR
          (NOT legacy_trio AND assets ? 'dp' AND jsonb_typeof(assets->'dp')='object'))
      )`)
    }
    // Upgrade surviving bundled assets in place. Preserve the original ids, likes,
    // history, edited metadata and featured selection. Never reinsert a deleted set.
    if (config.seeded) {
      for (const s of samples) {
        await c.query(
          'UPDATE wall24.sets SET assets=$2::jsonb,legacy_trio=false WHERE sample=true AND id=$1 AND assets IS DISTINCT FROM $2::jsonb',
          [s.id, JSON.stringify(s.assets)],
        )
      }
    } else {
      for (const [i, s] of samples.entries()) {
        await c.query(
          "INSERT INTO wall24.sets(id,title,category,mood,color,position,tags,assets,hero,sample,featured,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,now()-($11::int * interval '1 second')) ON CONFLICT DO NOTHING",
          [
            s.id,
            s.title,
            s.category,
            s.mood,
            s.color,
            s.position,
            s.tags,
            JSON.stringify(s.assets),
            s.hero,
            i === 0,
            i === 0 ? 10 : i,
          ],
        )
      }
      await c.query('UPDATE wall24.config SET seeded=true WHERE id=1')
    }
  })
  return adapter
}
export async function one(db, sql, args = []) {
  return (await db.query(sql, args)).rows[0]
}
