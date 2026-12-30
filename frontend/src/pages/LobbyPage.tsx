import { lazy, Suspense, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CenteredPage } from '../components/CenteredPage'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import { buttonClass } from '../components/ui/styles'
import { canCreateRooms } from '../lib/access'
import { parseRoomInput } from '../lib/roomCode'
import { saveHostKey } from '../lib/storage'
import { useFormError } from '../lib/useFormError'
import { useTitle } from '../lib/useTitle'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'
import { RecentRooms } from './RecentRooms'

const CreateRoomDialog = lazy(async () => ({
  default: (await import('../features/join/CreateRoomDialog')).CreateRoomDialog,
}))

export function LobbyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { instanceName, loaded, loginEnabled, registrationMode, roomCreation } = useConfigStore()
  const user = useAuthStore((state) => state.user)
  /** A code that led nowhere comes back here to be corrected. */
  const unknown = (useLocation().state as { unknownCode?: string } | null)?.unknownCode
  const [value, setValue] = useState(() => unknown?.toUpperCase() ?? '')
  const [edited, setEdited] = useState(false)
  const [creating, setCreating] = useState(false)
  const problem = useFormError()
  useTitle()

  const join = ({ code, hostKey }: ReturnType<typeof parseRoomInput>) => {
    if (hostKey) saveHostKey(code, hostKey)
    navigate(`/room/${code}`)
  }

  const change = (text: string) => {
    const input = parseRoomInput(text)
    setValue(input.isLink ? input.code.toUpperCase() : text.toUpperCase())
    setEdited(true)
    problem.clear()
    if (input.complete) join(input)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    problem.clear()
    const input = parseRoomInput(value)
    if (!input.code) return problem.fail('code', t('lobby.codeRequired'))
    if (!input.complete) return problem.fail('code', t('lobby.codeInvalid'))
    join(input)
  }

  return (
    <CenteredPage>
      <div>
        <h1 className="text-center text-3xl font-bold">{instanceName}</h1>
        <p className="mt-2 text-center text-muted">{t('lobby.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          id="code"
          label={t('lobby.enterCode')}
          error={problem.errorOf('code') ?? (unknown && !edited ? t('lobby.unknownCode') : undefined)}
          type="text"
          value={value}
          onChange={(e) => change(e.target.value)}
          className="text-center [&_input]:text-center [&_input]:text-2xl [&_input]:uppercase [&_input]:tracking-widest"
          placeholder={t('lobby.codeExample')}
          autoComplete="off"
          autoCapitalize="characters"
        />
        <Button type="submit" variant="primary" className="w-full">
          {t('lobby.join')}
        </Button>
      </form>

      {loaded && canCreateRooms(user, { roomCreation }) && (
        <Button className="w-full" onClick={() => setCreating(true)}>
          {t('lobby.createRoom')}
        </Button>
      )}
      {creating && (
        <Suspense fallback={null}>
          <CreateRoomDialog onClose={() => setCreating(false)} />
        </Suspense>
      )}
      {loaded && loginEnabled && (
        <div className="flex flex-wrap justify-center gap-4">
          <Link to={user ? '/admin' : '/admin/login'} className={buttonClass('link')}>
            {t(user ? 'lobby.dashboard' : 'lobby.login')}
          </Link>
          {!user && (registrationMode === 'domain' || registrationMode === 'open') && (
            <Link to="/register" className={buttonClass('link')}>
              {t('lobby.register')}
            </Link>
          )}
        </div>
      )}
      <RecentRooms />
    </CenteredPage>
  )
}
