const MAX_FAILS = 10
const WINDOW_MS = 15 * 60_000

const plain = (data) =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v?.toMillis ? v.toMillis() : v]))

// Counter check, code check and counter write share one transaction,
// so parallel guesses cannot slip past the limit.
// ponytail: lock is per sale, so an attacker can lock real visitors out for 15 min; go per-IP if that happens.
export async function openSale(db, saleId, code, now = Date.now()) {
  const saleRef = db.doc(`sales/${saleId}`)
  const attemptsRef = db.doc(`attempts/${saleId}`)
  const status = await db.runTransaction(async (tx) => {
    const [attempts, sale, access] = await tx.getAll(attemptsRef, saleRef, saleRef.collection('private').doc('access'))
    const prev = attempts.data()
    const live = prev && now - prev.windowStart < WINDOW_MS ? prev : { fails: 0, windowStart: now }
    if (live.fails >= MAX_FAILS) return 'locked'
    if (sale.exists && access.data()?.code === code) {
      const { hours, startedAt } = access.data()
      return hours && now >= startedAt.toMillis() + hours * 3_600_000 ? 'expired' : 'ok'
    }
    // missing sales get no counter doc, so random ids cannot fill the database
    if (sale.exists) tx.set(attemptsRef, { fails: live.fails + 1, windowStart: live.windowStart })
    return 'wrong'
  }, { maxAttempts: 50 })
  if (status !== 'ok') return { status }

  const [sale, items] = await Promise.all([saleRef.get(), saleRef.collection('items').orderBy('createdAt').get()])
  return {
    status,
    sale: plain(sale.data()),
    items: items.docs.map((d) => ({ slot: d.id, ...plain(d.data()) })),
  }
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export function injectMeta(html, { title, description, image }) {
  const tags = { 'og:type': 'website', 'og:site_name': 'Peppe Garage Sale', 'og:title': title, 'og:description': description, 'og:image': image }
  const block = Object.entries(tags)
    .filter(([, value]) => value)
    .map(([property, value]) => `<meta property="${property}" content="${escapeHtml(value)}">`)
    .join('')
  // replacer function: seller text containing "$&" must stay literal
  return html.replace(/<!--og-->[\s\S]*?<!--\/og-->/, () => block)
}
