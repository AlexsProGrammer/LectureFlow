import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'
import { useSetupStore } from '../store/useSetupStore'
import { ErrorState, Spinner } from './ui/States'

/** Waits for the server before any admin page is shown. */
export function AdminGuard() {
  const { t } = useTranslation()
  const location = useLocation()
  const { hasSuperAdmin, failed, checkStatus } = useSetupStore()
  const status = useAuthStore((state) => state.status)
  const load = useAuthStore((state) => state.load)
  const { loaded, loginEnabled } = useConfigStore()

  useEffect(() => {
    if (loaded && loginEnabled) checkStatus()
  }, [loaded, loginEnabled, checkStatus])

  if (loaded && !loginEnabled) return <Navigate to="/" replace />

  if (status === 'error' || (failed && hasSuperAdmin === null)) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <ErrorState
          message={t('errors.UNREACHABLE')}
          onRetry={() => {
            checkStatus()
            load()
          }}
        />
      </main>
    )
  }

  if (hasSuperAdmin === null || status === 'loading') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas">
        <Spinner />
      </main>
    )
  }

  if (hasSuperAdmin === false && location.pathname !== '/admin/setup') {
    return <Navigate to="/admin/setup" replace />
  }

  if (hasSuperAdmin === true && location.pathname === '/admin/setup') {
    return <Navigate to="/admin/login" replace />
  }

  return <Outlet />
}
