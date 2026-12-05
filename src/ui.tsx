import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { Item } from './data'
import { formatPrice } from './validate'

const TILT = [-7, 5, -3, 8, -5, 4]

export function Sticker({ item, index = 0, big = false }: { item: Item; index?: number; big?: boolean }) {
  const text = item.sold ? 'Vendido' : formatPrice(item.price)
  const size = item.sold ? '' : text.length >= 10 ? 'xlong' : text.length >= 8 ? 'long' : ''
  const style = { '--giro': `${TILT[Number(item.slot) % TILT.length]}deg`, '--i': index } as CSSProperties
  return <span className={['sticker', item.sold && 'sold', big && 'big', size].filter(Boolean).join(' ')} style={style}>{text}</span>
}

export function CopyButton({ value, children = 'Copiar', className = 'btn sm', label }: { value: string; children?: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch {
      prompt('Copie este texto', value)
    }
  }
  return <button type="button" className={className} aria-label={done ? undefined : label} onClick={copy}>{done ? 'Copiado' : children}</button>
}

export function Share({ url, title, children, className = 'btn', label }: { url: string; title: string; children: string; className?: string; label?: string }) {
  if (!navigator.share) return <CopyButton className={className} value={url} label={label}>Copiar enlace</CopyButton>
  return (
    // a dismissed share sheet rejects; nothing to report
    <button type="button" className={className} aria-label={label} onClick={() => navigator.share({ title, url }).catch(() => {})}>
      {children}
    </button>
  )
}

export const Loading = () => (
  <div className="wrap skeleton" aria-busy="true" aria-label="Cargando">
    <ul className="grid">
      {[0, 1, 2, 3].map((i) => <li key={i}><div className="photo" /><div className="bar" /></li>)}
    </ul>
  </div>
)

export const LoadError = () => (
  <div className="wrap narrow stack page">
    <h1>No se pudo cargar</h1>
    <p>Revise su conexión a internet y pruebe de nuevo.</p>
    <button className="btn primary" onClick={() => location.reload()}>Probar de nuevo</button>
  </div>
)

export const formatSinpe = (phone: string) => `${phone.slice(0, 4)}-${phone.slice(4)}`
export const formatIban = (iban: string) => iban.replace(/(.{4})/g, '$1 ').trim()
