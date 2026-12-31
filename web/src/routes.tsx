import type { ComponentType } from 'react'
import { Navigate, redirect, type RouteObject } from 'react-router'
import { AccountsReady, RequireSignedOut, RequireSignIn } from './auth/guards'
import { ClassicEntries } from './components/AccountModule'
import { Opening } from './components/Opening'
import { Shell } from './components/Shell'
import { NotFound } from './pages/NotFound'
import { PageError } from './pages/PageError'

// Each module is loaded when it is first opened, so the app itself starts quickly.
const home = () => import('./pages/Dashboard')
const accounts = () => import('./auth/account-pages')
const settings = () => import('./pages/settings-pages')
const backup = () => import('./backup/BackupPage')
const ai = () => import('./ai/AssistantPage')
const aiKeys = () => import('./ai/OwnKeysPage')
const waiting = () => import('./waiting/WaitingPage')
const reminder = () => import('./reminders/DailyReminderPage')
const lock = () => import('./lock/AppLockPage')
const search = () => import('./search/SearchPage')
const planner = () => import('./planner/PlannerPage')
const study = () => import('./study/pages')
const money = () => import('./money/pages')
const fitness = () => import('./fitness/pages')
const food = () => import('./food/pages')
const tasks = () => import('./tasks/pages')
const tuition = () => import('./tuition/pages')
const islamic = () => import('./islamic/pages')
const trackers = () => import('./trackers/pages')

/** Fetches the rest while the app is idle, so that pages open at once and also without a connection. */
export const preloadPages = () => Promise.allSettled([home, accounts, settings, backup, waiting, reminder, lock, ai, search, planner, study, money, fitness, food, tasks, tuition, trackers, islamic].map((load) => load()))

const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({ lazy: async () => ({ Component: (await load())[name] }) })

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    errorElement: <PageError />,
    // Until the code of the first page has arrived.
    HydrateFallback: Opening,
    children: [
      {
        errorElement: <PageError />,
        children: [
          { index: true, ...page(home, 'Dashboard') },
          { path: 'dashboard/classic', ...page(home, 'ClassicDashboard') },
          // With an account every module is fully editable; without one it lists the classic app's entries.
          {
            path: 'study',
            ...page(study, 'StudyLayout'),
            children: [
              { index: true, ...page(study, 'StudyOverview') },
              { path: 'planner', ...page(study, 'Planner') },
              { path: 'timer', ...page(study, 'TimerPage') },
              { path: 'subjects', ...page(study, 'Subjects') },
              { path: 'subjects/:subjectId', ...page(study, 'SubjectPage') },
              { path: 'exams', ...page(study, 'Exams') },
              { path: 'sessions', ...page(study, 'Sessions') },
              { path: 'analytics', ...page(study, 'Analytics') },
            ],
          },
          { path: 'study/classic', element: <ClassicEntries id="study" /> },
          {
            path: 'money',
            ...page(money, 'MoneyLayout'),
            children: [
              { index: true, ...page(money, 'MoneyOverview') },
              { path: 'months', ...page(money, 'Months') },
              { path: 'reports', ...page(money, 'Reports') },
              { path: 'transactions', ...page(money, 'Transactions') },
              { path: 'recurring', ...page(money, 'Recurring') },
              { path: 'budgets', ...page(money, 'Budgets') },
              { path: 'savings', ...page(money, 'Savings') },
              { path: 'debts', ...page(money, 'Debts') },
              { path: 'categories', ...page(money, 'Categories') },
            ],
          },
          { path: 'money/classic', element: <ClassicEntries id="money" /> },
          {
            path: 'fitness',
            ...page(fitness, 'FitnessLayout'),
            children: [
              { index: true, ...page(fitness, 'FitnessOverview') },
              { path: 'log', ...page(fitness, 'LogPage') },
              { path: 'workouts', ...page(fitness, 'Workouts') },
              { path: 'workouts/:workoutId', ...page(fitness, 'WorkoutPage') },
              { path: 'workouts/:workoutId/edit', ...page(fitness, 'EditWorkoutPage') },
              { path: 'plans', ...page(fitness, 'Plans') },
              { path: 'plans/new', ...page(fitness, 'PlanPage') },
              { path: 'plans/:planId', ...page(fitness, 'PlanPage') },
              { path: 'exercises', ...page(fitness, 'Exercises') },
              { path: 'exercises/:exerciseId', ...page(fitness, 'ExercisePage') },
              { path: 'body', ...page(fitness, 'Body') },
              { path: 'goals', ...page(fitness, 'Goals') },
              { path: 'reports', ...page(fitness, 'FitnessReports') },
            ],
          },
          { path: 'fitness/classic', element: <ClassicEntries id="fitness" /> },
          {
            path: 'food',
            ...page(food, 'FoodLayout'),
            children: [
              { index: true, ...page(food, 'Diary') },
              { path: 'planner', ...page(food, 'MealPlanner') },
              { path: 'plans', ...page(food, 'MealPlans') },
              { path: 'plans/:planId', ...page(food, 'MealPlanPage') },
              { path: 'foods', ...page(food, 'Foods') },
              { path: 'water', ...page(food, 'Water') },
              { path: 'goals', ...page(food, 'FoodGoals') },
              { path: 'history', ...page(food, 'FoodHistory') },
              { path: 'reports', ...page(food, 'FoodReports') },
            ],
          },
          { path: 'food/classic', element: <ClassicEntries id="food" /> },
          {
            path: 'tasks',
            ...page(tasks, 'TasksLayout'),
            children: [
              { index: true, ...page(tasks, 'TaskListPage') },
              { path: 'board', ...page(tasks, 'BoardPage') },
              { path: 'calendar', ...page(tasks, 'CalendarPage') },
              { path: 'item/:taskId', ...page(tasks, 'TaskPage') },
              { path: 'projects', ...page(tasks, 'Projects') },
              { path: 'projects/:projectId', ...page(tasks, 'ProjectPage') },
              { path: 'reports', ...page(tasks, 'ReportsPage') },
              { path: 'reminders', ...page(tasks, 'RemindersPage') },
            ],
          },
          { path: 'tasks/classic', element: <ClassicEntries id="tasks" /> },
          { path: 'settings/personalization', ...page(settings, 'Personalization') },
          { path: 'settings', ...page(settings, 'Settings') },
          { path: 'privacy', ...page(settings, 'Privacy') },
          { path: 'delete-account', ...page(settings, 'DeleteAccountHelp') },
          {
            element: <AccountsReady />,
            children: [
              {
                element: <RequireSignedOut />,
                children: [
                  { path: 'login', ...page(accounts, 'LogIn') },
                  { path: 'signup', ...page(accounts, 'SignUp') },
                  { path: 'forgot-password', ...page(accounts, 'ForgotPassword') },
                  { path: 'confirm-email', ...page(accounts, 'ConfirmEmail') },
                ],
              },
              { path: 'reset-password', ...page(accounts, 'ResetPassword') },
              {
                element: <RequireSignIn />,
                children: [
                  { path: 'account', ...page(accounts, 'Account') },
                  { path: 'settings/delete-data', ...page(accounts, 'DeleteDataPage') },
                  { path: 'search', ...page(search, 'SearchPage') },
                  { path: 'planner', ...page(planner, 'PlannerPage') },
                  { path: 'trackers', ...page(trackers, 'Trackers') },
                  { path: 'trackers/:trackerId', ...page(trackers, 'TrackerPage') },
                  { path: 'settings/backup', ...page(backup, 'BackupPage') },
                  { path: 'settings/daily-reminder', ...page(reminder, 'DailyReminderPage') },
                  { path: 'settings/app-lock', ...page(lock, 'AppLockPage') },
                  { path: 'waiting', ...page(waiting, 'WaitingPage') },
                  { path: 'assistant', ...page(ai, 'AssistantPage') },
                  { path: 'settings/ai-keys', ...page(aiKeys, 'OwnKeysPage') },
                  // Its address before there was a chat.
                  { path: 'settings/ai-test', element: <Navigate to="/assistant" replace /> },
                  {
                    path: 'islamic',
                    ...page(islamic, 'IslamicLayout'),
                    children: [
                      { index: true, ...page(islamic, 'PrayersPage') },
                      { path: 'tasbih', loader: () => redirect('/islamic/amal') },
                      { path: 'duas', loader: () => redirect('/islamic/amal?list=duas') },
                      { path: 'amal', ...page(islamic, 'AmalPage') },
                      { path: 'report', ...page(islamic, 'ReportPage') },
                    ],
                  },
                  {
                    path: 'tuition',
                    ...page(tuition, 'TuitionLayout'),
                    children: [
                      { index: true, ...page(tuition, 'TuitionOverview') },
                      { path: 'students', ...page(tuition, 'Students') },
                      { path: 'students/:studentId', ...page(tuition, 'StudentPage') },
                      { path: 'attendance', ...page(tuition, 'AttendancePage') },
                      { path: 'fees', ...page(tuition, 'Fees') },
                      { path: 'reports', ...page(tuition, 'Reports') },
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
