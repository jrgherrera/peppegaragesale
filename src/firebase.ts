import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'
import { connectStorageEmulator, getStorage } from 'firebase/storage'

// `npm run dev` and `vite build --mode emulator` never touch a real project
const emulate = import.meta.env.DEV || import.meta.env.MODE === 'emulator'
const env = import.meta.env

if (!emulate && !env.VITE_FIREBASE_PROJECT_ID) {
  throw new Error('Falta la configuración de Firebase: copie .env.example a .env.local')
}

const app = initializeApp(
  emulate
    ? { apiKey: 'demo', authDomain: 'demo-peppe-garage-sale.firebaseapp.com', projectId: 'demo-peppe-garage-sale', storageBucket: 'demo-peppe-garage-sale.appspot.com' }
    : {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
        appId: env.VITE_FIREBASE_APP_ID,
      },
)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
export const functions = getFunctions(app, 'us-central1')

if (emulate) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}
