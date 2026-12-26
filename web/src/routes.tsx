import type { RouteObject } from 'react-router'
import { Account } from './auth/Account'
import { AccountsReady, ForgotPassword, LogIn, RequireSignedOut, RequireSignIn, ResetPassword, SignUp } from './auth/pages'
import { Shell } from './components/Shell'
import { MODULES } from './modules'
import { Budgets } from './money/Budgets'
import { Categories } from './money/Categories'
import { ClassicMoney, MoneyLayout } from './money/MoneyLayout'
import { MoneyOverview } from './money/Overview'
import { Savings } from './money/Savings'
import { Transactions } from './money/Transactions'
import { Dashboard } from './pages/Dashboard'
import { ModulePage } from './pages/ModulePage'
import { NotFound } from './pages/NotFound'
import { PageError } from './pages/PageError'
import { Settings } from './pages/Settings'
import { AttendancePage } from './tuition/AttendancePage'
import { Fees } from './tuition/Fees'
import { TuitionOverview } from './tuition/Overview'
import { Reports } from './tuition/Reports'
import { StudentPage } from './tuition/StudentPage'
import { Students } from './tuition/Students'
import { TuitionLayout } from './tuition/TuitionLayout'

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
          ...MODULES.filter((module) => module.id !== 'money').map((module) => ({ path: module.id, element: <ModulePage key={module.id} module={module} /> })),
          // With an account Money is fully editable; without one it lists the classic app's entries.
          {
            path: 'money',
            element: <MoneyLayout />,
            children: [
              { index: true, element: <MoneyOverview /> },
              { path: 'transactions', element: <Transactions /> },
              { path: 'budgets', element: <Budgets /> },
              { path: 'savings', element: <Savings /> },
              { path: 'categories', element: <Categories /> },
            ],
          },
          { path: 'money/classic', element: <ClassicMoney /> },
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
              {
                element: <RequireSignIn />,
                children: [
                  { path: 'account', element: <Account /> },
                  {
                    path: 'tuition',
                    element: <TuitionLayout />,
                    children: [
                      { index: true, element: <TuitionOverview /> },
                      { path: 'students', element: <Students /> },
                      { path: 'students/:studentId', element: <StudentPage /> },
                      { path: 'attendance', element: <AttendancePage /> },
                      { path: 'fees', element: <Fees /> },
                      { path: 'reports', element: <Reports /> },
                    ],
                  },
                ],
              },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
