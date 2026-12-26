import type { RouteObject } from 'react-router'
import { Account } from './auth/Account'
import { AccountsReady, ForgotPassword, LogIn, RequireSignedOut, RequireSignIn, ResetPassword, SignUp } from './auth/pages'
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
          {
            element: <AccountsReady />,
            children: [
              {
                element: <RequireSignedOut />,
                children: [
                  { path: 'login', element: <LogIn /> },
                  { path: 'signup', element: <SignUp /> },
                  { path: 'forgot-password', element: <ForgotPassword /> },
                ],
              },
              { path: 'reset-password', element: <ResetPassword /> },
              { element: <RequireSignIn />, children: [{ path: 'account', element: <Account /> }] },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
