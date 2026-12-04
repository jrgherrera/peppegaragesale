import { test, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { injectMeta, openSale } from '../functions/lib.js'

// firebase-admin lives in functions/, not the root
const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { initializeApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')

let db
before(() => {
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
  db = getFirestore(initializeApp({ projectId: 'demo-peppe-garage-sale' }))
})
beforeEach(async () => {
  await db.recursiveDelete(db.collection('sales'))
  await db.recursiveDelete(db.collection('attempts'))
  await db.doc('sales/ana').set({ title: 'Venta', visibility: 'private', whatsapp: '88880000' })
  await db.doc('sales/ana/private/access').set({ code: '123456' })
  await db.doc('sales/ana/items/0').set({ title: 'Silla', createdAt: new Date(1000) })
})

const MIN = 60_000

test('right code returns the sale and items, without the code', async () => {
  const r = await openSale(db, 'ana', '123456', 0)
  assert.equal(r.status, 'ok')
  assert.equal(r.sale.title, 'Venta')
  assert.deepEqual(r.items, [{ slot: '0', title: 'Silla', createdAt: 1000 }])
  assert.ok(!JSON.stringify(r).includes('123456'))
})

test('wrong code and missing sale look the same', async () => {
  assert.deepEqual(await openSale(db, 'ana', '000000', 0), { status: 'wrong' })
  assert.deepEqual(await openSale(db, 'nadie', '123456', 0), { status: 'wrong' })
})

test('after 10 wrong codes even the right one is locked, for 15 minutes', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await openSale(db, 'ana', '000000', i)).status, 'wrong')
  assert.equal((await openSale(db, 'ana', '000000', MIN)).status, 'locked')
  assert.equal((await openSale(db, 'ana', '123456', 14 * MIN)).status, 'locked')
  assert.equal((await openSale(db, 'ana', '123456', 16 * MIN)).status, 'ok')
})

test('parallel guesses cannot slip past the limit', async () => {
  const results = await Promise.all(Array.from({ length: 25 }, () => openSale(db, 'ana', '000000', 0)))
  assert.equal(results.filter((r) => r.status === 'wrong').length, 10)
})

const HOUR = 60 * MIN
const timed = () => db.doc('sales/ana/private/access').set({ code: '123456', hours: 1, startedAt: new Date(0) })

test('a timed code opens until its deadline, then is expired', async () => {
  await timed()
  assert.equal((await openSale(db, 'ana', '123456', HOUR - 1)).status, 'ok')
  assert.deepEqual(await openSale(db, 'ana', '123456', HOUR), { status: 'expired' })
})

test('after the deadline a wrong code is still just wrong, and the right one does not count as a failure', async () => {
  await timed()
  for (let i = 0; i < 20; i++) assert.equal((await openSale(db, 'ana', '123456', HOUR)).status, 'expired')
  assert.equal((await openSale(db, 'ana', '000000', HOUR)).status, 'wrong')
})

test('lockout wins over expired', async () => {
  await timed()
  for (let i = 0; i < 10; i++) await openSale(db, 'ana', '000000', HOUR)
  assert.equal((await openSale(db, 'ana', '123456', HOUR)).status, 'locked')
})

test('link preview escapes seller text and replaces the default tags', () => {
  const html = '<head><!--og--><meta property="og:title" content="x"><!--/og--></head>'
  const out = injectMeta(html, { title: '"><script>alert(1)</script>', description: "a & b's $& $1", image: 'https://x/y.jpg?a=1&b=2' })
  assert.ok(!out.includes('<script>'))
  assert.ok(!out.includes('content="x"'))
  assert.match(out, /og:site_name" content="Peppe Garage Sale"/)
  assert.match(out, /og:title" content="&quot;&gt;&lt;script&gt;/)
  assert.match(out, /a &amp; b&#39;s \$&amp; \$1/)
  assert.match(out, /og:image" content="https:\/\/x\/y\.jpg\?a=1&amp;b=2"/)
})

test('link preview without a photo has no image tag', () => {
  assert.ok(!injectMeta('<!--og--><!--/og-->', { title: 't', description: 'd' }).includes('og:image'))
})
