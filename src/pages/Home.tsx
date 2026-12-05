import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth'
import { auth } from '../firebase'
import { FREE_LIMIT } from '../data'

export function Home({ signedIn }: { signedIn: boolean }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')

  async function signIn() {
    setError('')
    try {
      await signInWithPopup(auth, new GoogleAuthProvider())
      navigate('/panel')
    } catch {
      setError('No se pudo entrar. Permita las ventanas emergentes y pruebe de nuevo.')
    }
  }

  const tilt = (deg: number) => ({ '--giro': `${deg}deg` }) as CSSProperties
  return (
    <main className="wrap narrow stack page">
      <p className="brand">Peppe Garage Sale</p>
      <div className="row hero-stickers" aria-hidden="true">
        <span className="sticker big" style={tilt(-9)}>₡5 000</span>
        <span className="sticker big low" style={tilt(6)}>₡12 000</span>
        <span className="sticker big sold" style={tilt(-3)}>Vendido</span>
      </div>
      <h1>Venda lo que ya no usa con un solo enlace</h1>
      <p>Suba las fotos, ponga los precios y mande el enlace por WhatsApp. Quien lo abra no necesita crear cuenta.</p>
      {signedIn
        ? <Link className="btn primary block" to="/panel">Ir a Mi Garage</Link>
        : <button className="btn primary block" onClick={signIn}>Entrar con Google</button>}
      {error && <p className="alert" role="alert">{error}</p>}
      <p className="small muted">Gratis: una venta con hasta {FREE_LIMIT} artículos.</p>
    </main>
  )
}
