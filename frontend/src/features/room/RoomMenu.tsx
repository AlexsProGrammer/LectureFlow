import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { LayoutDashboard, LogOut, MoreVertical, ToggleRight, XCircle } from 'lucide-react'
import { LanguageSelect } from '../../components/LanguageSelect'
import { LegalFooter } from '../../components/LegalFooter'
import { Menu, MenuItem } from '../../components/ui/Menu'
import api from '../../lib/api'
import { errorCode } from '../../lib/errorText'
import { useRoomStore } from '../../store/room'
import { useAuthStore } from '../../store/useAuthStore'
import { confirm } from '../../store/useConfirmStore'
import { useToastStore } from '../../store/useToastStore'

// Only hosts need it.
const FeaturesDialog = lazy(async () => ({ default: (await import('./FeaturesDialog')).FeaturesDialog }))

/** What does not fit into the header. Hosts find more here than participants. */
export function RoomMenu({ code }: { code: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isHost = useRoomStore((state) => state.isHost)
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const showNotice = useToastStore((state) => state.showNotice)
  // Closing and logging out need an account; a guest room ends on its own.
  const account = isHost && user
  const [features, setFeatures] = useState(false)

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action()
    } catch (err) {
      showNotice(`errors.${errorCode(err) ?? 'UNREACHABLE'}`)
    }
  }

  const closeRoom = async () => {
    const message = t('admin.dashboard.closeConfirm', { code: code.toUpperCase() })
    if (!(await confirm({ message, confirmLabel: t('room.menu.close'), danger: true }))) return
    await attempt(async () => {
      await api.delete(`/rooms/${code}`)
      navigate('/admin')
    })
  }

  return (
    <>
    <Menu label={t('room.menu.label')} icon={<MoreVertical aria-hidden size={20} />}>
      {account && (
        <MenuItem onSelect={() => navigate('/admin')}>
          <LayoutDashboard aria-hidden className="h-4 w-4" />
          {t('room.menu.dashboard')}
        </MenuItem>
      )}
      {isHost && (
        <MenuItem onSelect={() => setFeatures(true)}>
          <ToggleRight aria-hidden className="h-4 w-4" />
          {t('room.features.menu')}
        </MenuItem>
      )}
      <div className="px-4 py-2">
        <LanguageSelect className="!w-full" />
      </div>
      {account && (
        <>
          <MenuItem danger onSelect={closeRoom}>
            <XCircle aria-hidden className="h-4 w-4" />
            {t('room.menu.close')}
          </MenuItem>
          <MenuItem
            onSelect={() =>
              attempt(async () => {
                await logout()
                navigate('/admin/login', { replace: true })
              })
            }
          >
            <LogOut aria-hidden className="h-4 w-4" />
            {t('admin.layout.logout')}
          </MenuItem>
        </>
      )}
      <LegalFooter />
    </Menu>
    {features && (
      <Suspense fallback={null}>
        <FeaturesDialog onClose={() => setFeatures(false)} />
      </Suspense>
    )}
    </>
  )
}
