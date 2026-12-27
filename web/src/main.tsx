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
import { readSupabaseConfig } from './lib/supabaseConfig'
import { routes } from './routes'

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

const config = readSupabaseConfig(import.meta.env)
const client = config && (await createAuthClient(config))

createRoot(root).render(
  <StrictMode>
    <AuthProvider client={client}>
      <RouterProvider router={createBrowserRouter(routes)} />
    </AuthProvider>
  </StrictMode>,
)
