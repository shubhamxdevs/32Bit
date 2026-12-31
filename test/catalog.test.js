import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { bundled, initialCatalog, acceptCatalog } from '../src/catalog.js'
import seeds from '../server/seeds.json' with { type: 'json' }

test('seed data has 20 matching local files and browsable previews', () => {
  assert.equal(bundled.length, 5)
  for (const s of seeds) {
    assert.ok(statSync('public' + s.hero).size)
    assert.equal(Object.keys(s.assets).length, 4)
    for (const a of Object.values(s.assets)) {
      assert.equal(statSync('server/samples/' + a.key).size, a.bytes)
      assert.ok(statSync('public' + a.thumb.split('?')[0]).size)
    }
  }
})
test('public cache strips extra fields, respects edits and deletions, and fails safely', () => {
  let raw
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => raw,
      setItem: (_, value) => {
        raw = value
      },
    },
  })
  assert.deepEqual(initialCatalog(), bundled)
  const edit = { ...bundled[0], title: 'New title', privateValue: 'private' }
  const upload = { ...bundled[1], id: 'upload-1', sample: false }
  const rows = acceptCatalog([edit, upload])
  assert.equal(rows[1].hero, '/api/previews/upload-1/desktop')
  assert.equal(initialCatalog()[0].title, 'New title')
  assert.equal(initialCatalog().length, 2)
  assert.ok(!raw.includes('private'))
  assert.throws(() => acceptCatalog([{}]))
  assert.equal(initialCatalog().length, 2)
  raw = JSON.stringify({ at: Date.now() - 86400001, rows })
  assert.deepEqual(initialCatalog(), bundled)
  raw = '{malformed'
  assert.deepEqual(initialCatalog(), bundled)
  acceptCatalog([])
  assert.deepEqual(initialCatalog(), [])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabled')
    },
  })
  assert.deepEqual(acceptCatalog(bundled), bundled)
  assert.deepEqual(initialCatalog(), bundled)
})
