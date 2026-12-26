import type { RouteObject } from 'react-router'
import { Shell } from './components/Shell'
import { MODULES } from './modules'
import { Dashboard } from './pages/Dashboard'
import { ModulePage } from './pages/ModulePage'
import { NotFound } from './pages/NotFound'
import { PageError } from './pages/PageError'
import { Settings } from './pages/Settings'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    errorElement: <PageError />,
    children: [
      {
        errorElement: <PageError />,
        children: [
          { index: true, element: <Dashboard /> },
          ...MODULES.map((module) => ({ path: module.id, element: <ModulePage key={module.id} module={module} /> })),
          { path: 'settings', element: <Settings /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
