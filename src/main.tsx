import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'
import { Home } from './pages/Home'
import { ItemEdit } from './pages/ItemEdit'
import { Panel } from './pages/Panel'
import { Visitor } from './pages/Visitor'
import { Loading } from './ui'
import './styles.css'

function App() {
  const [user, setUser] = useState<User | null>() // undefined = still checking
  useEffect(() => onAuthStateChanged(auth, setUser), [])

  const seller = (page: (uid: string) => React.ReactNode) =>
    user === undefined ? <Loading /> : user ? page(user.uid) : <Navigate to="/" replace />

  return (
    <>
      {user && (
        <header className="topbar">
          <Link className="back" to="/panel">Mi Garage</Link>
          <button className="back" onClick={() => signOut(auth)}>Salir</button>
        </header>
      )}
      <Routes>
        <Route path="/" element={<Home signedIn={!!user} />} />
        <Route path="/panel" element={seller((uid) => <Panel uid={uid} />)} />
        <Route path="/panel/articulo/:slot" element={seller((uid) => <ItemEdit uid={uid} />)} />
        <Route path="/v/:saleId/:slot?" element={<Visitor />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
