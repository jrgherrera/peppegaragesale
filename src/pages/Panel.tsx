import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase'
import { DURATIONS, getSeller, saveSale, setCode } from '../data'
import type { Item, Sale } from '../data'
import { CopyButton, LoadError, Loading } from '../ui'
import { formatPrice, newCode, parseIban, parsePhone } from '../validate'

type Seller = Awaited<ReturnType<typeof getSeller>>

const SAVE_ERROR = 'No se pudo guardar. Revise su conexión y pruebe de nuevo.'

export function Panel({ uid }: { uid: string }) {
  const [data, setData] = useState<Seller>()
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)

  const load = useCallback(() => getSeller(uid).then(setData, () => setFailed(true)), [uid])
  useEffect(() => { load() }, [load])

  if (failed) return <LoadError />
  if (!data) return <Loading />

  const { sale } = data
  const topbar = (
    <div className="topbar">
      <span>Mi venta</span>
      <button className="back" onClick={() => signOut(auth)}>Salir</button>
    </div>
  )

  if (!sale || editing) {
    return (
      <main className="wrap narrow stack">
        {topbar}
        <h1>{sale ? 'Datos de la venta' : 'Empiece por los datos de la venta'}</h1>
        {!sale && <p className="muted">Después agrega los artículos.</p>}
        <SaleForm uid={uid} sale={sale} onSaved={async () => { await load(); setEditing(false); scrollTo(0, 0) }} />
        {sale && <button className="btn block" onClick={() => setEditing(false)}>Cancelar</button>}
      </main>
    )
  }

  return (
    <main className="wrap">
      {topbar}
      <header className="head">
        <h1>{sale.title}</h1>
        <p className="pre">{sale.description}</p>
        <div className="row actions">
          <Share url={`${location.origin}/v/${uid}`} title={sale.title} />
          <Link className="btn" to={`/v/${uid}`}>Ver como visitante</Link>
          <button className="btn" onClick={() => setEditing(true)}>Editar datos</button>
        </div>
      </header>
      <div className="layout">
        <Items items={data.items} limit={data.limit} />
        <Privacy uid={uid} sale={sale} code={data.code} hours={data.hours} deadline={data.deadline} reload={load} />
      </div>
    </main>
  )
}

function Share({ url, title }: { url: string; title: string }) {
  if (!navigator.share) return <CopyButton className="btn primary" value={url}>Copiar enlace</CopyButton>
  return (
    // a dismissed share sheet rejects; nothing to report
    <button className="btn primary" onClick={() => navigator.share({ title, url }).catch(() => {})}>
      Compartir enlace
    </button>
  )
}

function Items({ items, limit }: { items: Item[]; limit: number }) {
  const full = items.length >= limit
  return (
    <section className="stack">
      <h2>Artículos</h2>
      <ul className="dots" aria-hidden="true">
        {Array.from({ length: Math.max(limit, items.length) }, (_, i) => (
          <li key={i} className={items[i] ? (items[i].sold ? 'gone' : 'used') : ''} />
        ))}
      </ul>
      <p>{items.length} de {limit} usados. Amarillo disponible, rojo vendido.</p>
      {full && <p className="note">Llegó al límite gratis de {limit} artículos. Elimine uno para agregar otro.</p>}
      {full
        ? <button className="btn primary block" disabled>Agregar artículo</button>
        : <Link className="btn primary block" to="/panel/articulo/nuevo">Agregar artículo</Link>}
      {items.length === 0 && <p className="muted">Todavía no hay artículos. Agregue el primero con una foto y su precio.</p>}
      <ul className="list">
        {items.map((item) => (
          <li key={item.slot}>
            <div className="photo"><img src={item.photos[0]?.url} alt="" /></div>
            <span>
              <strong>{item.title}</strong>
              <span className="small muted">{formatPrice(item.price)}{item.sold && ', vendido'}</span>
            </span>
            <Link className="btn sm" to={`/panel/articulo/${item.slot}`} aria-label={`Editar ${item.title}`}>Editar</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Privacy({ uid, sale, code, hours, deadline, reload }: {
  uid: string; sale: Sale; code: string; hours: number; deadline: number | null; reload: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(change: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await change()
      await reload()
    } catch {
      setError(SAVE_ERROR)
    }
    setBusy(false)
  }

  return (
    <aside className="panelbox stack">
      <fieldset disabled={busy}>
        <legend>Quién puede verla</legend>
        <div className="chips">
          {(['public', 'private'] as const).map((value) => (
            <label key={value}>
              <input type="radio" name="visibility" checked={sale.visibility === value}
                onChange={() => run(() => saveSale(uid, { ...sale, visibility: value }, false))} />
              <span>{value === 'public' ? 'Pública' : 'Privada'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {sale.visibility === 'public'
        ? <p className="small">Cualquier persona con el enlace ve la venta y los datos de pago.</p>
        : (
          <div className="stack">
            <p className="small">Además del enlace piden este código. Envíelo aparte, solo a quien quiera.</p>
            <p className="code">{code.slice(0, 3)} {code.slice(3)}</p>
            <div className="row">
              <CopyButton value={code} />
              <button className="btn sm" disabled={busy} onClick={() => run(() => setCode(uid, newCode(), hours))}>Cambiar código</button>
            </div>
            <fieldset disabled={busy}>
              <legend>Vence</legend>
              <div className="chips">
                {DURATIONS.map(([value, label]) => (
                  <label key={value}>
                    {/* onClick, not onChange: tapping the selected one restarts the timer */}
                    <input type="radio" name="duration" checked={hours === value} readOnly
                      onClick={() => run(() => setCode(uid, code, value))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {deadline && (deadline > Date.now()
              ? <p className="small">Vence el {new Date(deadline).toLocaleString('es-CR', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
              : <p className="note">El código venció. Elija un tiempo para reactivarlo.</p>)}
          </div>
        )}
      {error && <p className="alert" role="alert">{error}</p>}
    </aside>
  )
}

function SaleForm({ uid, sale, onSaved }: { uid: string; sale: Sale | null; onSaved: () => void }) {
  const [form, setForm] = useState({
    title: sale?.title ?? '',
    description: sale?.description ?? '',
    sinpe: sale?.sinpe ?? '',
    iban: sale?.iban ?? '',
    holderName: sale?.holderName ?? '',
    whatsapp: sale?.whatsapp ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const field = (name: keyof typeof form) => ({
    id: name,
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const sinpe = form.sinpe.trim() ? parsePhone(form.sinpe) : ''
    const iban = form.iban.trim() ? parseIban(form.iban) : ''
    const whatsapp = parsePhone(form.whatsapp || form.sinpe)
    if (!form.title.trim()) return setError('Escriba un título.')
    if (sinpe === null) return setError('El SINPE Móvil debe tener 8 dígitos.')
    if (iban === null) return setError('Revise la cuenta IBAN: empieza con CR y tiene 22 caracteres.')
    if (!sinpe && !iban) return setError('Complete SINPE Móvil, cuenta IBAN o ambos.')
    if (!form.holderName.trim()) return setError('Escriba a nombre de quién está la cuenta.')
    if (!whatsapp) return setError('El WhatsApp debe tener 8 dígitos.')

    setError('')
    setBusy(true)
    try {
      await saveSale(uid, {
        title: form.title.trim(),
        description: form.description.trim(),
        holderName: form.holderName.trim(),
        sinpe, iban, whatsapp,
        visibility: sale?.visibility ?? 'public',
      }, !sale)
      onSaved()
    } catch {
      setError(SAVE_ERROR)
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div><label htmlFor="title">Título</label><input type="text" maxLength={80} placeholder="Nos mudamos: venta de garaje" {...field('title')} /></div>
      <div><label htmlFor="description">Descripción</label><textarea maxLength={1000} placeholder="Cuándo y dónde se retira, qué hay" {...field('description')} /></div>
      <h2>Cómo le pagan</h2>
      <p className="small muted">Complete SINPE, cuenta IBAN o ambos.</p>
      <div><label htmlFor="sinpe">SINPE Móvil</label><input type="tel" inputMode="numeric" placeholder="8888-8888" {...field('sinpe')} /></div>
      <div><label htmlFor="iban">Cuenta IBAN</label><input type="text" autoCapitalize="characters" placeholder="CR00 0000 0000 0000 0000 00" {...field('iban')} /></div>
      <div><label htmlFor="holderName">A nombre de</label><input type="text" maxLength={80} {...field('holderName')} /></div>
      <div>
        <label htmlFor="whatsapp">WhatsApp para consultas</label>
        <input type="tel" inputMode="numeric" placeholder={parsePhone(form.sinpe) ?? '8888-8888'} {...field('whatsapp')} />
        <p className="hint">Si lo deja vacío se usa el número de SINPE.</p>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? 'Guardando…' : sale ? 'Guardar cambios' : 'Crear venta'}</button>
    </form>
  )
}
