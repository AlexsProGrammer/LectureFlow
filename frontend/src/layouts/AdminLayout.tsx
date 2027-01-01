import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BookOpen, ChartColumn, Info, LayoutDashboard, LogOut, Menu as MenuIcon, UserCog, Users } from 'lucide-react'
import { LanguageSelect } from '../components/LanguageSelect'
import { SkipLink } from '../components/SkipLink'
import { Badge } from '../components/ui/Badge'
import { Button, IconButton } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { canCreateRooms } from '../lib/access'
import { errorText } from '../lib/errorText'
import { useMediaQuery } from '../lib/useMediaQuery'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function AdminLayout() {
  const { t } = useTranslation()
  const location = useLocation()
  const instanceName = useConfigStore((state) => state.instanceName)
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const roomCreation = useConfigStore((state) => state.roomCreation)
  const wide = useMediaQuery('(min-width: 768px)')
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  // A chosen entry closes the menu.
  useEffect(() => setMenuOpen(false), [location.pathname, wide])

  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/admin/login?next=${next}`} replace />
  }

  const handleLogout = async () => {
    try {
      await logout()
      navigate('/admin/login', { replace: true })
    } catch (err) {
      setLogoutError(errorText(t, err))
    }
  }

  const navItems = [
    { path: '/admin', label: t('admin.dashboard.title'), icon: LayoutDashboard },
    ...(canCreateRooms(user, { roomCreation })
      ? [
          { path: '/admin/quizzes', label: t('admin.layout.quizzes'), icon: BookOpen },
          { path: '/admin/results', label: t('admin.results.title'), icon: ChartColumn },
        ]
      : []),
    ...(user.role === 'superadmin' ? [{ path: '/admin/users', label: t('admin.users.title'), icon: Users }] : []),
    ...(user.role === 'admin' || user.role === 'superadmin'
      ? [{ path: '/admin/info', label: t('admin.info.title'), icon: Info }]
      : []),
    { path: '/admin/account', label: t('admin.layout.account'), icon: UserCog },
  ]

  const brand = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate text-lg font-bold">{instanceName}</span>
      {user.role === 'superadmin' && <Badge tone="primary">{t('admin.layout.superBadge')}</Badge>}
    </span>
  )

  const menu = (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <nav aria-label={t('admin.layout.sidebar')} className="flex-1">
        {navItems.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/admin'}
            className={({ isActive }) =>
              `mb-1 flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                isActive ? 'bg-primary-soft text-primary-text' : 'text-fg-soft hover:bg-subtle'
              }`
            }
          >
            <Icon aria-hidden className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      {logoutError && (
        <p role="alert" className="text-sm text-danger">
          {logoutError}
        </p>
      )}
      <LanguageSelect className="!w-full" />
      <Button onClick={() => void handleLogout()}>
        <LogOut aria-hidden className="h-4 w-4" />
        {t('admin.layout.logout')}
      </Button>
    </div>
  )

  return (
    <div className="flex min-h-dvh flex-col bg-canvas md:flex-row">
      <SkipLink />
      {wide ? (
        <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-surface p-4">
          {brand}
          {menu}
        </aside>
      ) : (
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-surface px-2 py-1">
          <IconButton label={t('admin.layout.openMenu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <MenuIcon aria-hidden size={22} />
          </IconButton>
          {brand}
        </header>
      )}
      {!wide && menuOpen && (
        <Dialog drawer title={instanceName} onClose={() => setMenuOpen(false)}>
          <div className="flex min-h-[calc(100dvh-6rem)] flex-col">{menu}</div>
        </Dialog>
      )}

      <main id="main" tabIndex={-1} className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}
