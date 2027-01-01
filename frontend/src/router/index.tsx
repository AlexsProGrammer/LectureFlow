import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
import { ErrorPage } from '../components/ErrorPage'
import { Spinner } from '../components/ui/States'
import { LobbyPage } from '../pages/LobbyPage'
import { ShortLink } from './ShortLink'

/**
 * Only the start page is part of the first download. A student needs the room
 * and nothing of the administration.
 */
const lazy = <M,>(load: () => Promise<M>, name: keyof M): RouteObject['lazy'] => {
  return async () => ({ Component: (await load())[name] as React.ComponentType })
}

const shared = { errorElement: <ErrorPage />, hydrateFallbackElement: <Spinner /> }

export const router = createBrowserRouter([
  { path: '/', element: <LobbyPage />, ...shared },
  { path: '/room/:code', lazy: lazy(() => import('../features/room/LiveRoomPage'), 'LiveRoomPage'), ...shared },
  { path: '/room/:code/present', lazy: lazy(() => import('../features/present/PresenterPage'), 'PresenterPage'), ...shared },
  { path: '/j/:code', element: <ShortLink />, ...shared },
  { path: '/register', lazy: lazy(() => import('../pages/RegisterPage'), 'RegisterPage'), ...shared },
  { path: '/verify', lazy: lazy(() => import('../pages/VerifyPage'), 'VerifyPage'), ...shared },
  { path: '/forgot', lazy: lazy(() => import('../pages/ForgotPage'), 'ForgotPage'), ...shared },
  { path: '/reset', lazy: lazy(() => import('../pages/ResetPage'), 'ResetPage'), ...shared },
  {
    lazy: lazy(() => import('../components/AdminGuard'), 'AdminGuard'),
    ...shared,
    children: [
      { path: '/admin/login', lazy: lazy(() => import('../pages/AdminLoginPage'), 'AdminLoginPage') },
      { path: '/admin/setup', lazy: lazy(() => import('../pages/AdminSetupPage'), 'AdminSetupPage') },
      {
        path: '/admin',
        lazy: lazy(() => import('../layouts/AdminLayout'), 'AdminLayout'),
        children: [
          { index: true, lazy: lazy(() => import('../pages/AdminDashboardPage'), 'AdminDashboardPage') },
          { path: 'users', lazy: lazy(() => import('../pages/AdminUsersPage'), 'AdminUsersPage') },
          { path: 'info', lazy: lazy(() => import('../pages/AdminInfoPage'), 'AdminInfoPage') },
          { path: 'account', lazy: lazy(() => import('../pages/AdminAccountPage'), 'AdminAccountPage') },
          { path: 'quizzes', lazy: lazy(() => import('../features/admin/QuizList'), 'QuizList') },
          { path: 'results', lazy: lazy(() => import('../features/admin/results/RunList'), 'RunList') },
          { path: 'results/:runId', lazy: lazy(() => import('../features/admin/results/RunPage'), 'RunPage') },
          { path: 'quizzes/new', lazy: lazy(() => import('../features/admin/editor/QuizEditorPage'), 'QuizEditorPage') },
          {
            path: 'quizzes/:quizId/edit',
            lazy: lazy(() => import('../features/admin/editor/QuizEditorPage'), 'QuizEditorPage'),
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
