import { test, before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore'
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage'

let env: RulesTestEnvironment
const rules = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-peppe-garage-sale',
    firestore: { rules: rules('firestore.rules'), host: '127.0.0.1', port: 8080 },
    storage: { rules: rules('storage.rules'), host: '127.0.0.1', port: 9199 },
  })
})
beforeEach(async () => {
  await env.clearFirestore()
  await env.clearStorage()
})
after(() => env.cleanup())

const owner = () => env.authenticatedContext('ana')
const other = () => env.authenticatedContext('beto')
const anon = () => env.unauthenticatedContext()

const sale = (extra = {}) => ({
  title: 'Venta', description: '', sinpe: '88880000', iban: '', holderName: 'Ana',
  whatsapp: '88880000', visibility: 'public', updatedAt: serverTimestamp(), ...extra,
})
const item = (extra = {}) => ({
  title: 'Silla', description: '', price: 5000, condition: 'Usado', sold: false,
  photos: [{ n: 0, url: 'https://example.com/a.jpg' }], createdAt: serverTimestamp(), ...extra,
})

async function seed(visibility = 'public') {
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore()
    await setDoc(doc(db, 'sales/ana'), sale({ visibility }))
    await setDoc(doc(db, 'sales/ana/private/access'), { code: '123456' })
    await setDoc(doc(db, 'sales/ana/items/0'), item())
  })
}

test('owner creates their own sale and code; others cannot', async () => {
  const db = owner().firestore()
  await assertSucceeds(setDoc(doc(db, 'sales/ana'), sale()))
  await assertSucceeds(setDoc(doc(db, 'sales/ana/private/access'), { code: '123456' }))
  await assertFails(setDoc(doc(other().firestore(), 'sales/ana'), sale()))
  await assertFails(setDoc(doc(anon().firestore(), 'sales/ana'), sale()))
})

test('the code timer has a fixed shape and starts at server time', async () => {
  const access = doc(owner().firestore(), 'sales/ana/private/access')
  const code = '123456'
  for (const hours of [1, 24, 72]) await assertSucceeds(setDoc(access, { code, hours, startedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(access, { code }))
  for (const bad of [
    { code, hours: 2, startedAt: serverTimestamp() },
    { code, hours: 24 },
    { code, startedAt: serverTimestamp() },
    { code, hours: 24, startedAt: Timestamp.fromMillis(Date.now() + 86_400_000) },
    { code, hours: 24, startedAt: serverTimestamp(), extra: 1 },
  ]) await assertFails(setDoc(access, bad))
})

test('sale is validated', async () => {
  const ref_ = doc(owner().firestore(), 'sales/ana')
  await assertFails(setDoc(ref_, sale({ sinpe: '', iban: '' })))
  await assertFails(setDoc(ref_, sale({ whatsapp: '123' })))
  await assertFails(setDoc(ref_, sale({ title: '' })))
  await assertFails(setDoc(ref_, sale({ visibility: 'secret' })))
  await assertFails(setDoc(ref_, sale({ extra: 1 })))
  await assertSucceeds(setDoc(ref_, sale({ sinpe: '', iban: 'CR05015202001026284066' })))
})

test('public sale is readable by anyone, but sales cannot be listed', async () => {
  await seed('public')
  const db = anon().firestore()
  await assertSucceeds(getDoc(doc(db, 'sales/ana')))
  await assertSucceeds(getDocs(collection(db, 'sales/ana/items')))
  await assertFails(getDocs(collection(db, 'sales')))
  await assertFails(getDoc(doc(db, 'sales/ana/private/access')))
})

test('private sale, its items and its code are hidden from everyone but the owner', async () => {
  await seed('private')
  for (const c of [anon(), other()]) {
    await assertFails(getDoc(doc(c.firestore(), 'sales/ana')))
    await assertFails(getDocs(collection(c.firestore(), 'sales/ana/items')))
    await assertFails(getDoc(doc(c.firestore(), 'sales/ana/private/access')))
  }
  await assertSucceeds(getDoc(doc(owner().firestore(), 'sales/ana')))
  await assertSucceeds(getDocs(collection(owner().firestore(), 'sales/ana/items')))
})

test('item limit is 20, enforced by the id', async () => {
  await seed()
  const db = owner().firestore()
  await assertSucceeds(setDoc(doc(db, 'sales/ana/items/19'), item()))
  for (const id of ['20', '01', '-1', 'abc']) await assertFails(setDoc(doc(db, `sales/ana/items/${id}`), item()))
  const batch = writeBatch(db)
  for (let i = 1; i < 25; i++) if (i !== 19) batch.set(doc(db, `sales/ana/items/${i}`), item())
  await assertFails(batch.commit())
})

test('console-set itemLimit raises the cap; the user cannot set it', async () => {
  await seed()
  const db = owner().firestore()
  await assertFails(setDoc(doc(db, 'users/ana'), { itemLimit: 999 }))
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/ana'), { itemLimit: 30 }))
  await assertSucceeds(getDoc(doc(db, 'users/ana')))
  await assertSucceeds(setDoc(doc(db, 'sales/ana/items/25'), item()))
  await assertFails(setDoc(doc(db, 'sales/ana/items/30'), item()))
})

test('items are validated and only the owner writes them', async () => {
  await seed()
  const db = owner().firestore()
  for (const bad of [{ price: -1 }, { price: 1.5 }, { condition: 'Roto' }, { photos: [] },
    { photos: Array(5).fill({ n: 0, url: 'x' }) }, { title: '' }, { extra: 1 }])
    await assertFails(setDoc(doc(db, 'sales/ana/items/1'), item(bad)))
  await assertSucceeds(updateDoc(doc(db, 'sales/ana/items/0'), { sold: true }))
  await assertFails(updateDoc(doc(other().firestore(), 'sales/ana/items/0'), { sold: false }))
  await assertFails(deleteDoc(doc(other().firestore(), 'sales/ana/items/0')))
  await assertSucceeds(deleteDoc(doc(db, 'sales/ana/items/0')))
})

test('nobody touches the attempts counter', async () => {
  await assertFails(getDoc(doc(owner().firestore(), 'attempts/ana')))
  await assertFails(setDoc(doc(owner().firestore(), 'attempts/ana'), { fails: 0 }))
})

const jpg = new Uint8Array([0xff, 0xd8, 0xff])
const meta = { contentType: 'image/jpeg' }

test('photos: owner uploads within limits', async () => {
  const s = owner().storage()
  await assertSucceeds(uploadBytes(ref(s, 'sales/ana/0/0.jpg'), jpg, meta))
  await assertSucceeds(uploadBytes(ref(s, 'sales/ana/19/3.jpg'), jpg, meta))
  await assertFails(uploadBytes(ref(s, 'sales/ana/20/0.jpg'), jpg, meta))
  await assertFails(uploadBytes(ref(s, 'sales/ana/0/4.jpg'), jpg, meta))
  await assertFails(uploadBytes(ref(s, 'sales/ana/0/1.jpg'), jpg, { contentType: 'text/html' }))
  await assertFails(uploadBytes(ref(s, 'sales/ana/0/1.jpg'), new Uint8Array(1024 * 1024), meta))
  await assertFails(uploadBytes(ref(other().storage(), 'sales/ana/0/1.jpg'), jpg, meta))
  await assertSucceeds(deleteObject(ref(s, 'sales/ana/0/0.jpg')))
})

test('photos cannot be fetched by guessing the path', async () => {
  await assertSucceeds(uploadBytes(ref(owner().storage(), 'sales/ana/0/0.jpg'), jpg, meta))
  await assertFails(getBytes(ref(anon().storage(), 'sales/ana/0/0.jpg')))
  await assertFails(getBytes(ref(other().storage(), 'sales/ana/0/0.jpg')))
})
