import './styles/fonts.css'
import './styles/tokens.css'
import './styles/app.css'
import './styles/appearance.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { AuthProvider } from './auth/AuthProvider'
import { createAuthClient } from './auth/client'
import { AppLock } from './lock/AppLock'
import { readSupabaseConfig } from './lib/supabaseConfig'
import { connectPhone, isNative } from './native'
import { preloadPages, routes } from './routes'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

const config = readSupabaseConfig(import.meta.env)
const client = config && (await createAuthClient(config))

const router = createBrowserRouter(routes)
if (isNative()) {
  void connectPhone(
    // A link from an email carries a code that has to be read when the app starts. Any other link is an ordinary page.
    (address) => (/[?#]/.test(address) ? window.location.replace(address) : void router.navigate(address)),
    () => {
      // Nothing behind the lock may move. The app goes to the background instead.
      if (document.querySelector('[data-lock]')) return false
      const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
      if (open) {
        const cancel = new Event('cancel', { cancelable: true })
        if (open.dispatchEvent(cancel)) open.close()
        return true
      }
      if (window.location.pathname === '/' || !((window.history.state as { idx?: number } | null)?.idx)) return false
      void router.navigate(-1)
      return true
    },
  )
}

createRoot(root).render(
  <StrictMode>
    <AuthProvider client={client}>
      <AppLock>
        <RouterProvider router={router} />
      </AppLock>
    </AuthProvider>
  </StrictMode>,
)

setTimeout(() => void preloadPages(), 2500)
