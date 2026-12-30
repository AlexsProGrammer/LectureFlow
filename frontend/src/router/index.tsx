import { createBrowserRouter } from 'react-router-dom'
import { PublicLayout } from '../layouts/PublicLayout'
import { AdminLayout } from '../layouts/AdminLayout'
import { AdminGuard } from '../components/AdminGuard'
import { LobbyPage } from '../pages/LobbyPage'
import { LiveRoomPage } from '../features/room/LiveRoomPage'
import { AdminLoginPage } from '../pages/AdminLoginPage'
import { AdminDashboardPage } from '../pages/AdminDashboardPage'
import { AdminAccountPage } from '../pages/AdminAccountPage'
import { AdminSetupPage } from '../pages/AdminSetupPage'
import { AdminUsersPage } from '../pages/AdminUsersPage'
import { RegisterPage } from '../pages/RegisterPage'
import { VerifyPage } from '../pages/VerifyPage'
import { ForgotPage } from '../pages/ForgotPage'
import { ResetPage } from '../pages/ResetPage'
import { QuizList } from '../features/admin/QuizList'
import { RunList } from '../features/admin/results/RunList'
import { RunPage } from '../features/admin/results/RunPage'

// Only hosts need the editor and its validation rules.
const quizEditor = async () => ({
  Component: (await import('../features/admin/editor/QuizEditorPage')).QuizEditorPage,
})

export const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      {
        index: true,
        element: <LobbyPage />,
      },
      {
        path: 'room/:code',
        element: <LiveRoomPage />,
      },
      { path: 'register', element: <RegisterPage /> },
      { path: 'verify', element: <VerifyPage /> },
      { path: 'forgot', element: <ForgotPage /> },
      { path: 'reset', element: <ResetPage /> },
    ],
  },
  {
    element: <AdminGuard />,
    children: [
      {
        path: '/admin/login',
        element: <AdminLoginPage />,
      },
      {
        path: '/admin/setup',
        element: <AdminSetupPage />,
      },
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          {
            index: true,
            element: <AdminDashboardPage />,
          },
          { path: 'users', element: <AdminUsersPage /> },
          {
            path: 'account',
            element: <AdminAccountPage />,
          },
          {
            path: 'quizzes',
            element: <QuizList />,
          },
          {
            path: 'results',
            element: <RunList />,
          },
          {
            path: 'results/:runId',
            element: <RunPage />,
          },
          {
            path: 'quizzes/new',
            lazy: quizEditor,
          },
          {
            path: 'quizzes/:quizId/edit',
            lazy: quizEditor,
          },
        ],
      },
    ],
  },
])
