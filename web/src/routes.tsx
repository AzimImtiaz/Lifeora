import type { RouteObject } from 'react-router'
import { ClassicEntries } from './components/AccountModule'
import { Account } from './auth/Account'
import { AccountsReady, ForgotPassword, LogIn, RequireSignedOut, RequireSignIn, ResetPassword, SignUp } from './auth/pages'
import { BackupPage } from './backup/BackupPage'
import { Shell } from './components/Shell'
import { Body } from './fitness/Body'
import { ExercisePage } from './fitness/ExercisePage'
import { Exercises } from './fitness/Exercises'
import { FitnessLayout } from './fitness/FitnessLayout'
import { Goals } from './fitness/Goals'
import { FitnessOverview } from './fitness/Overview'
import { PlanPage } from './fitness/PlanPage'
import { Plans } from './fitness/Plans'
import { FitnessReports } from './fitness/Reports'
import { Diary } from './food/Diary'
import { FoodGoals } from './food/Goals'
import { FoodHistory } from './food/History'
import { FoodLayout } from './food/FoodLayout'
import { FoodReports } from './food/Reports'
import { Foods } from './food/Foods'
import { MealPlanPage } from './food/MealPlanPage'
import { MealPlans } from './food/MealPlans'
import { MealPlanner } from './food/Planner'
import { Water } from './food/Water'
import { EditWorkoutPage, LogPage } from './fitness/WorkoutEditor'
import { WorkoutPage } from './fitness/WorkoutPage'
import { Workouts } from './fitness/Workouts'
import { Budgets } from './money/Budgets'
import { Categories } from './money/Categories'
import { MoneyLayout } from './money/MoneyLayout'
import { MoneyOverview } from './money/Overview'
import { Savings } from './money/Savings'
import { Transactions } from './money/Transactions'
import { ClassicDashboard, Dashboard } from './pages/Dashboard'
import { NotFound } from './pages/NotFound'
import { PageError } from './pages/PageError'
import { Personalization } from './pages/Personalization'
import { Settings } from './pages/Settings'
import { Analytics } from './study/Analytics'
import { Exams } from './study/Exams'
import { StudyOverview } from './study/Overview'
import { Planner } from './study/Planner'
import { Sessions } from './study/Sessions'
import { StudyLayout } from './study/StudyLayout'
import { SubjectPage } from './study/SubjectPage'
import { Subjects } from './study/Subjects'
import { TimerPage } from './study/TimerPage'
import { BoardPage } from './tasks/BoardPage'
import { CalendarPage } from './tasks/CalendarPage'
import { TaskListPage } from './tasks/ListPage'
import { ProjectPage } from './tasks/ProjectPage'
import { Projects } from './tasks/Projects'
import { RemindersPage } from './tasks/RemindersPage'
import { ReportsPage } from './tasks/ReportsPage'
import { TaskPage } from './tasks/TaskPage'
import { TasksLayout } from './tasks/TasksLayout'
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
          { path: 'dashboard/classic', element: <ClassicDashboard /> },
          // With an account every module is fully editable; without one it lists the classic app's entries.
          {
            path: 'study',
            element: <StudyLayout />,
            children: [
              { index: true, element: <StudyOverview /> },
              { path: 'planner', element: <Planner /> },
              { path: 'timer', element: <TimerPage /> },
              { path: 'subjects', element: <Subjects /> },
              { path: 'subjects/:subjectId', element: <SubjectPage /> },
              { path: 'exams', element: <Exams /> },
              { path: 'sessions', element: <Sessions /> },
              { path: 'analytics', element: <Analytics /> },
            ],
          },
          { path: 'study/classic', element: <ClassicEntries id="study" /> },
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
          { path: 'money/classic', element: <ClassicEntries id="money" /> },
          {
            path: 'fitness',
            element: <FitnessLayout />,
            children: [
              { index: true, element: <FitnessOverview /> },
              { path: 'log', element: <LogPage /> },
              { path: 'workouts', element: <Workouts /> },
              { path: 'workouts/:workoutId', element: <WorkoutPage /> },
              { path: 'workouts/:workoutId/edit', element: <EditWorkoutPage /> },
              { path: 'plans', element: <Plans /> },
              { path: 'plans/new', element: <PlanPage /> },
              { path: 'plans/:planId', element: <PlanPage /> },
              { path: 'exercises', element: <Exercises /> },
              { path: 'exercises/:exerciseId', element: <ExercisePage /> },
              { path: 'body', element: <Body /> },
              { path: 'goals', element: <Goals /> },
              { path: 'reports', element: <FitnessReports /> },
            ],
          },
          { path: 'fitness/classic', element: <ClassicEntries id="fitness" /> },
          {
            path: 'food',
            element: <FoodLayout />,
            children: [
              { index: true, element: <Diary /> },
              { path: 'planner', element: <MealPlanner /> },
              { path: 'plans', element: <MealPlans /> },
              { path: 'plans/:planId', element: <MealPlanPage /> },
              { path: 'foods', element: <Foods /> },
              { path: 'water', element: <Water /> },
              { path: 'goals', element: <FoodGoals /> },
              { path: 'history', element: <FoodHistory /> },
              { path: 'reports', element: <FoodReports /> },
            ],
          },
          { path: 'food/classic', element: <ClassicEntries id="food" /> },
          {
            path: 'tasks',
            element: <TasksLayout />,
            children: [
              { index: true, element: <TaskListPage /> },
              { path: 'board', element: <BoardPage /> },
              { path: 'calendar', element: <CalendarPage /> },
              { path: 'item/:taskId', element: <TaskPage /> },
              { path: 'projects', element: <Projects /> },
              { path: 'projects/:projectId', element: <ProjectPage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'reminders', element: <RemindersPage /> },
            ],
          },
          { path: 'tasks/classic', element: <ClassicEntries id="tasks" /> },
          { path: 'settings/personalization', element: <Personalization /> },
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
                  { path: 'settings/backup', element: <BackupPage /> },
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
