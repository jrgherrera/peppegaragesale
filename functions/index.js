import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { setGlobalOptions } from 'firebase-functions/v2'
import { injectMeta, openSale } from './lib.js'

initializeApp()
setGlobalOptions({ region: 'us-central1', maxInstances: 5 })

const ID = /^[A-Za-z0-9_-]{1,128}$/

export const openPrivateSale = onCall(async ({ data }) => {
  const { saleId, code } = data ?? {}
  if (!ID.test(saleId ?? '') || !/^\d{6}$/.test(code ?? '')) {
    throw new HttpsError('invalid-argument', 'Código inválido')
  }
  const { status, sale, items } = await openSale(getFirestore(), saleId, code)
  if (status === 'locked') throw new HttpsError('resource-exhausted', 'Demasiados intentos')
  if (status === 'expired') throw new HttpsError('failed-precondition', 'Código vencido')
  if (status === 'wrong') throw new HttpsError('permission-denied', 'Código incorrecto')
  return { sale, items }
})

// the project's own hosting, never the request's Host header
const SITE = process.env.FUNCTIONS_EMULATOR
  ? 'http://127.0.0.1:5000'
  : `https://${process.env.GCLOUD_PROJECT}.web.app`

const GENERIC = { title: 'Peppe Garage Sale', description: 'Abra el enlace para ver los artículos y precios.' }

async function previewFor(saleId, slot) {
  const saleRef = getFirestore().doc(`sales/${saleId}`)
  const sale = (await saleRef.get()).data()
  // private or missing: nothing about the sale may leak into the preview
  if (sale?.visibility !== 'public') return GENERIC

  const items = saleRef.collection('items')
  const item = slot
    ? (await items.doc(slot).get()).data()
    : (await items.orderBy('createdAt').limit(1).get()).docs[0]?.data()
  const image = item?.photos?.[0]?.url

  if (slot && item) {
    const price = item.sold ? 'Vendido' : `₡${item.price.toLocaleString('es-CR')}`
    return { title: `${item.title}, ${price}`, description: sale.title, image }
  }
  return { title: sale.title, description: sale.description.replace(/\s+/g, ' ') || GENERIC.description, image }
}

export const salePreview = onRequest(async (req, res) => {
  const [, saleId, slot] = req.path.split('/').filter(Boolean)
  const page = await fetch(`${SITE}/index.html`)
  if (!page.ok) return void res.status(502).send('No se pudo cargar la página')
  const html = await page.text()

  const meta = ID.test(saleId ?? '')
    ? await previewFor(saleId, /^\d{1,3}$/.test(slot ?? '') ? slot : undefined)
    : GENERIC

  res.set('Cache-Control', 'public, max-age=0, s-maxage=300')
  res.type('html').send(injectMeta(html, meta))
})
