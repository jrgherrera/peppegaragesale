import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { visitSale } from '../data'
import type { Item, Sale, Visit } from '../data'
import { CopyButton, formatIban, formatSinpe, LoadError, Loading, Share, Sticker } from '../ui'
import { formatPrice, whatsappUrl } from '../validate'

export function Visitor() {
  const { saleId = '', slot } = useParams()
  const { hash } = useLocation()
  const [visit, setVisit] = useState<Visit>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const key = `code:${saleId}`

  const load = useCallback(async (code: string | null) => {
    setBusy(true)
    setFailed(false)
    try {
      const result = await visitSale(saleId, code)
      if (result.status === 'ok' && code) sessionStorage.setItem(key, code)
      else if (result.status === 'wrong' || result.status === 'expired') sessionStorage.removeItem(key)
      setVisit(result)
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }, [saleId, key])

  useEffect(() => { load(sessionStorage.getItem(key)) }, [load, key])

  const ready = visit?.status === 'ok'
  useEffect(() => {
    if (hash === '#pagar') document.getElementById('pagar')?.scrollIntoView()
    else scrollTo(0, 0)
  }, [slot, hash, ready])

  if (failed) return <LoadError />
  if (!visit) return <Loading />
  if (visit.status === 'missing') {
    return <main className="wrap narrow stack page"><h1>Esta venta no existe</h1><p>Pida el enlace otra vez a quien se lo mandó.</p></main>
  }
  if (visit.status !== 'ok') return <CodeGate status={visit.status} busy={busy} onCode={load} />

  const { sale, items } = visit
  if (!slot) return <SaleView saleId={saleId} sale={sale} items={items} />
  const item = items.find((i) => i.slot === slot)
  return <ItemView saleId={saleId} sale={sale} item={item} />
}

function CodeGate({ status, busy, onCode }: { status: 'private' | 'wrong' | 'expired' | 'blocked'; busy: boolean; onCode: (code: string) => void }) {
  const [code, setCode] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (code.length === 6) onCode(code)
  }

  if (status === 'blocked') {
    return (
      <main className="wrap narrow stack page">
        <h1>Demasiados intentos</h1>
        <p className="alert" role="alert">Se bloqueó la entrada a esta venta por varios códigos incorrectos. Pruebe de nuevo en 15 minutos.</p>
      </main>
    )
  }
  return (
    <form className="wrap narrow stack page" onSubmit={submit}>
      <h1>Esta venta es privada</h1>
      <p>Ingrese el código de 6 dígitos que le dio la persona que vende.</p>
      <div>
        <label htmlFor="code">Código</label>
        <input id="code" className={status === 'wrong' ? 'code-in bad' : 'code-in'} type="text" inputMode="numeric"
          autoComplete="one-time-code" maxLength={6} value={code} aria-invalid={status === 'wrong'}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
      {status === 'wrong' && <p className="alert" role="alert">Ese código no abre esta venta. Revíselo o pídalo de nuevo.</p>}
      {status === 'expired' && <p className="alert" role="alert">Este código ya venció.</p>}
      <button className="btn primary block" disabled={busy || code.length < 6}>{busy ? 'Revisando…' : 'Ver la venta'}</button>
    </form>
  )
}

function SaleView({ saleId, sale, items }: { saleId: string; sale: Sale; items: Item[] }) {
  const message = `Hola, vi su venta «${sale.title}»: ${location.origin}/v/${saleId}`
  return (
    <main className="wrap">
      <header className="head">
        <h1>{sale.title}</h1>
        <p className="pre">{sale.description}</p>
      </header>
      <div className="layout">
        {items.length === 0
          ? <p className="muted">Todavía no hay artículos en esta venta.</p>
          : (
            <ul className="grid stick">
              {items.map((item, index) => (
                <li key={item.slot}>
                  <Link className={item.sold ? 'item is-sold' : 'item'} to={`/v/${saleId}/${item.slot}`}>
                    <div className="photo">
                      <img src={item.photos[0]?.url} alt="" loading="lazy" />
                      <Sticker item={item} index={index} />
                    </div>
                    <h3>{item.title}</h3>
                    <p className="small muted">{item.condition}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        <aside className="pay" id="pagar">
          <h2>Cómo pagar</h2>
          <dl>
            {sale.sinpe && (
              <div><span><dt>SINPE Móvil</dt><dd>{formatSinpe(sale.sinpe)}</dd></span><CopyButton value={sale.sinpe} /></div>
            )}
            {sale.iban && (
              <div><span><dt>Cuenta IBAN</dt><dd>{formatIban(sale.iban)}</dd></span><CopyButton value={sale.iban} /></div>
            )}
            <div><span><dt>A nombre de</dt><dd>{sale.holderName}</dd></span></div>
          </dl>
          <p className="small muted">Escriba antes de pagar para confirmar que el artículo sigue disponible.</p>
          <a className="btn wa block" href={whatsappUrl(sale.whatsapp, message)} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
        </aside>
      </div>
    </main>
  )
}

function ItemView({ saleId, sale, item }: { saleId: string; sale: Sale; item?: Item }) {
  const [shown, setShown] = useState(0)
  const back = <Link className="back" to={`/v/${saleId}`}>Volver a la venta</Link>

  if (!item) {
    return <main className="wrap narrow stack">{back}<h1>Este artículo ya no está</h1></main>
  }
  const message = `Hola, me interesa «${item.title}» (${formatPrice(item.price)}): ${location.origin}/v/${saleId}/${item.slot}`
  return (
    <main className="wrap">
      {back}
      <div className="layout detail">
        <div className={item.sold ? 'hero-photo item is-sold' : 'hero-photo'}>
          <div className="photo">
            <img src={item.photos[shown]?.url ?? item.photos[0]?.url} alt={item.title} />
            <Sticker item={item} big />
          </div>
          {item.photos.length > 1 && (
            <div className="thumbs">
              {item.photos.map((p, i) => (
                <button key={p.url} className="photo" aria-label={`Ver foto ${i + 1}`} aria-pressed={i === shown} onClick={() => setShown(i)}>
                  <img src={p.url} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="stack info">
          <h1>{item.title}</h1>
          {item.sold
            ? <>
                <p>Este artículo ya se vendió.</p>
                <Link className="btn primary block" to={`/v/${saleId}`}>Ver lo que queda</Link>
              </>
            : <>
                <p><strong>{item.condition}</strong></p>
                <p className="pre">{item.description}</p>
                <a className="btn wa block" href={whatsappUrl(sale.whatsapp, message)} target="_blank" rel="noreferrer">Preguntar por WhatsApp</a>
                <p className="small muted">Se abre WhatsApp con un mensaje listo sobre este artículo.</p>
                <Link className="btn block" to={`/v/${saleId}#pagar`}>Ver cómo pagar</Link>
              </>}
          <Share url={`${location.origin}/v/${saleId}/${item.slot}`} title={item.title} className="btn block">Compartir artículo</Share>
        </div>
      </div>
    </main>
  )
}
