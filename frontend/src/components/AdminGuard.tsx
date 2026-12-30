import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'
import { useSetupStore } from '../store/useSetupStore'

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
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-4 text-center">
        <p role="alert" className="text-red-600">{t('errors.UNREACHABLE')}</p>
        <button
          onClick={() => {
            checkStatus()
            load()
          }}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
        >
          {t('common.retry')}
        </button>
      </div>
    )
  }

  if (hasSuperAdmin === null || status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-500">{t('common.loading')}</p>
      </div>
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
