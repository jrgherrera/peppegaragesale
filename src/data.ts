// Every Firestore, Storage and function call lives here.
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, functions, storage } from './firebase'
import { freePhotoNumbers, newCode } from './validate'

export const FREE_LIMIT = 20
// hours a private code lasts; 0 = no limit. firestore.rules allows the same values
export const DURATIONS = [[1, '1 hora'], [24, '24 horas'], [72, '3 días'], [0, 'Sin límite']] as const
export const CONDITIONS = ['Nuevo', 'Como nuevo', 'Buen estado', 'Usado', 'Para repuestos'] as const

export type Sale = {
  title: string
  description: string
  sinpe: string
  iban: string
  holderName: string
  whatsapp: string
  visibility: 'public' | 'private'
}
export type Photo = { n: number; url: string }
export type ItemFields = { title: string; description: string; price: number; condition: string }
export type Item = ItemFields & { slot: string; sold: boolean; photos: Photo[] }

const saleRef = (uid: string) => doc(db, 'sales', uid)
const accessRef = (uid: string) => doc(db, 'sales', uid, 'private', 'access')
const itemRef = (uid: string, slot: string) => doc(db, 'sales', uid, 'items', slot)
const photoRef = (uid: string, slot: string, n: number) => ref(storage, `sales/${uid}/${slot}/${n}.jpg`)

async function getItems(uid: string): Promise<Item[]> {
  const snap = await getDocs(query(collection(db, 'sales', uid, 'items'), orderBy('createdAt')))
  return snap.docs.map((d) => ({ ...(d.data() as Item), slot: d.id }))
}

export async function getSeller(uid: string) {
  const [sale, items, user, access] = await Promise.all([
    getDoc(saleRef(uid)),
    getItems(uid),
    getDoc(doc(db, 'users', uid)),
    getDoc(accessRef(uid)),
  ])
  const hours = (access.data()?.hours as number | undefined) ?? 0
  return {
    sale: (sale.data() as Sale | undefined) ?? null,
    items,
    limit: (user.data()?.itemLimit as number | undefined) ?? FREE_LIMIT,
    code: (access.data()?.code as string | undefined) ?? '',
    hours,
    deadline: hours ? (access.data()!.startedAt.toMillis() as number) + hours * 3_600_000 : null,
  }
}

export async function saveSale(uid: string, sale: Sale, isNew: boolean) {
  const { title, description, sinpe, iban, holderName, whatsapp, visibility } = sale
  const batch = writeBatch(db)
  batch.set(saleRef(uid), { title, description, sinpe, iban, holderName, whatsapp, visibility, updatedAt: serverTimestamp() })
  if (isNew) batch.set(accessRef(uid), { code: newCode() })
  await batch.commit()
}

// every write restarts the timer
export const setCode = (uid: string, code: string, hours: number) =>
  setDoc(accessRef(uid), hours ? { code, hours, startedAt: serverTimestamp() } : { code })

export async function saveItem(
  uid: string,
  slot: string,
  isNew: boolean,
  fields: ItemFields,
  { kept, added, removed }: { kept: Photo[]; added: Blob[]; removed: Photo[] },
) {
  const numbers = freePhotoNumbers(kept.map((p) => p.n), added.length)
  const uploaded = await Promise.all(
    added.map(async (blob, i) => {
      const target = photoRef(uid, slot, numbers[i])
      await uploadBytes(target, blob, { contentType: 'image/jpeg' })
      return { n: numbers[i], url: await getDownloadURL(target) }
    }),
  )
  const photos = [...kept, ...uploaded]
  if (isNew) await setDoc(itemRef(uid, slot), { ...fields, photos, sold: false, createdAt: serverTimestamp() })
  else await updateDoc(itemRef(uid, slot), { ...fields, photos })
  await deletePhotos(uid, slot, removed.filter((p) => !numbers.includes(p.n)))
}

export const setSold = (uid: string, slot: string, sold: boolean) => updateDoc(itemRef(uid, slot), { sold })

export async function deleteItem(uid: string, item: Item) {
  await deleteDoc(itemRef(uid, item.slot))
  await deletePhotos(uid, item.slot, item.photos)
}

// a leftover file is harmless (it gets overwritten when the slot is reused), so failures are ignored
const deletePhotos = (uid: string, slot: string, photos: Photo[]) =>
  Promise.allSettled(photos.map((p) => deleteObject(photoRef(uid, slot, p.n))))

export type Visit =
  | { status: 'ok'; sale: Sale; items: Item[] }
  | { status: 'private' | 'wrong' | 'expired' | 'blocked' | 'missing' }

export async function visitSale(saleId: string, code: string | null): Promise<Visit> {
  try {
    const snap = await getDoc(saleRef(saleId))
    if (!snap.exists()) return { status: 'missing' }
    return { status: 'ok', sale: snap.data() as Sale, items: await getItems(saleId) }
  } catch (error) {
    if ((error as { code?: string }).code !== 'permission-denied') throw error
  }
  if (!code) return { status: 'private' }
  try {
    const open = httpsCallable<{ saleId: string; code: string }, { sale: Sale; items: Item[] }>(functions, 'openPrivateSale')
    return { status: 'ok', ...(await open({ saleId, code })).data }
  } catch (error) {
    const reason = (error as { code?: string }).code
    if (reason === 'functions/permission-denied') return { status: 'wrong' }
    if (reason === 'functions/failed-precondition') return { status: 'expired' }
    if (reason === 'functions/resource-exhausted') return { status: 'blocked' }
    throw error
  }
}
