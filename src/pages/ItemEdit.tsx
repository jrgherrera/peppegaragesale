import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { CONDITIONS, deleteItem, getSeller, saveItem, setSold } from '../data'
import type { Item, Photo } from '../data'
import { shrink } from '../photo'
import { LoadError, Loading } from '../ui'
import { firstFreeSlot, parsePrice } from '../validate'

type Seller = Awaited<ReturnType<typeof getSeller>>

export function ItemEdit({ uid }: { uid: string }) {
  const { slot: param } = useParams()
  const [data, setData] = useState<Seller>()
  const [failed, setFailed] = useState(false)

  useEffect(() => { getSeller(uid).then(setData, () => setFailed(true)) }, [uid])

  if (failed) return <LoadError />
  if (!data) return <Loading />

  const isNew = param === 'nuevo'
  const item = data.items.find((i) => i.slot === param)
  if (!data.sale || (!isNew && !item)) return <Navigate to="/panel" replace />

  const slot = isNew ? firstFreeSlot(data.items.map((i) => i.slot), data.limit) : item!.slot
  if (slot === null) {
    return (
      <main className="wrap narrow stack page">
        <p className="note">Llegó al límite gratis de {data.limit} artículos. Elimine uno para agregar otro.</p>
        <Link className="btn primary block" to="/panel">Volver a Mi Garage</Link>
      </main>
    )
  }
  return <Form key={param} uid={uid} slot={slot} item={item} />
}

function Form({ uid, slot, item }: { uid: string; slot: string; item?: Item }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState(item?.title ?? '')
  const [price, setPrice] = useState(item ? String(item.price) : '')
  const [condition, setCondition] = useState(item?.condition ?? 'Buen estado')
  const [description, setDescription] = useState(item?.description ?? '')
  const [kept, setKept] = useState<Photo[]>(item?.photos ?? [])
  const [removed, setRemoved] = useState<Photo[]>([])
  const [added, setAdded] = useState<{ blob: Blob; url: string }[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const count = kept.length + added.length

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, 4 - count)
    event.target.value = ''
    setError('')
    setBusy(true)
    try {
      const blobs = await Promise.all(files.map(shrink))
      setAdded((old) => [...old, ...blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))])
    } catch {
      setError('No se pudo leer esa foto. Use una imagen JPG o PNG.')
    }
    setBusy(false)
  }

  async function run(change: () => Promise<unknown>) {
    setError('')
    setBusy(true)
    try {
      await change()
      navigate('/panel')
    } catch {
      setError('No se pudo guardar. Revise su conexión y pruebe de nuevo.')
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const amount = parsePrice(price)
    if (count === 0) return setError('Agregue al menos una foto.')
    if (!title.trim()) return setError('Escriba el nombre del artículo.')
    if (amount === null) return setError('Escriba el precio en colones, sin decimales. Por ejemplo 15 000.')
    run(() => saveItem(uid, slot, !item, { title: title.trim(), description: description.trim(), price: amount, condition },
      { kept, added: added.map((a) => a.blob), removed }))
  }

  const photo = (url: string, remove: () => void, i: number) => (
    <div className="photo" key={url}>
      <img src={url} alt={`Foto ${i + 1}`} />
      <button type="button" className="remove" onClick={remove} aria-label={`Quitar foto ${i + 1}`}>Quitar</button>
    </div>
  )

  return (
    <main className="wrap narrow">
      <Link className="back" to="/panel">Volver a Mi Garage</Link>
      <form className="stack" onSubmit={submit} noValidate>
        <h1>{item ? 'Editar artículo' : 'Nuevo artículo'}</h1>
        <fieldset disabled={busy}>
          <legend>Fotos</legend>
          <div className="drop">
            {kept.map((p, i) => photo(p.url, () => { setKept(kept.filter((x) => x !== p)); setRemoved([...removed, p]) }, i))}
            {added.map((a, i) => photo(a.url, () => { URL.revokeObjectURL(a.url); setAdded(added.filter((x) => x !== a)) }, kept.length + i))}
            {count < 4 && (
              <label className="add">
                Agregar foto
                <input type="file" accept="image/*" multiple onChange={pick} />
              </label>
            )}
          </div>
          <p className="hint">Hasta 4. La primera es la portada.</p>
        </fieldset>
        <div><label htmlFor="title">Nombre</label><input id="title" type="text" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div>
          <label htmlFor="price">Precio</label>
          <div className="money"><span aria-hidden="true">₡</span><input id="price" type="text" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        </div>
        <fieldset>
          <legend>Estado</legend>
          <div className="chips">
            {CONDITIONS.map((c) => (
              <label key={c}><input type="radio" name="condition" checked={condition === c} onChange={() => setCondition(c)} /><span>{c}</span></label>
            ))}
          </div>
        </fieldset>
        <div><label htmlFor="description">Descripción</label><textarea id="description" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Un momento…' : 'Guardar artículo'}</button>
        {item && (
          <>
            <button type="button" className="btn block" disabled={busy} onClick={() => run(() => setSold(uid, slot, !item.sold))}>
              {item.sold ? 'Marcar como disponible' : 'Marcar como vendido'}
            </button>
            <button type="button" className="btn danger block" disabled={busy}
              onClick={() => confirm(`¿Eliminar «${item.title}»? No se puede deshacer.`) && run(() => deleteItem(uid, item))}>
              Eliminar artículo
            </button>
          </>
        )}
      </form>
    </main>
  )
}
