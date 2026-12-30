import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { CenteredPage } from '../components/CenteredPage'
import { SecretLink } from '../components/SecretLink'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import { buttonClass } from '../components/ui/styles'
import api from '../lib/api'
import { hostLink, saveHostKey } from '../lib/storage'
import { useFormError } from '../lib/useFormError'
import { useTitle } from '../lib/useTitle'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function LobbyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { instanceName, loaded, loginEnabled, registrationMode, roomCreation } = useConfigStore()
  const user = useAuthStore((state) => state.user)
  /** A room just created without an account: its key is shown once. */
  const [created, setCreated] = useState<{ code: string; hostKey: string } | null>(null)
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState('')
  const problem = useFormError()
  useTitle(created?.code.toUpperCase())

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    problem.clear()

    if (!code.trim()) return problem.fail('code', t('lobby.codeRequired'))
    if (code.trim().length !== 6) return problem.fail('code', t('lobby.codeInvalid'))
    navigate(`/room/${code.trim().toLowerCase()}`)
  }

  const createRoom = async () => {
    problem.clear()
    setCreating(true)
    try {
      const { data } = await api.post<{ code: string; hostKey?: string }>('/rooms', {})
      if (!data.hostKey) return navigate(`/room/${data.code}`)
      saveHostKey(data.code, data.hostKey)
      setCreated({ code: data.code, hostKey: data.hostKey })
    } catch (err) {
      problem.failWith(err, 'code')
    } finally {
      setCreating(false)
    }
  }

  if (created) {
    return (
      <CenteredPage>
        <h1 className="text-center text-2xl font-bold">{t('guest.created')}</h1>
        <p className="text-center font-mono text-4xl tracking-widest text-primary-text">{created.code.toUpperCase()}</p>
        <p className="text-center text-sm font-semibold text-warning">{t('guest.warning')}</p>
        <SecretLink title={t('guest.hostLink')} hint={t('guest.linkHint')} link={hostLink(created.code, created.hostKey)} copyLabel={t('guest.copy')} />
        <Button variant="primary" className="w-full" onClick={() => navigate(`/room/${created.code}`)}>
          {t('guest.open')}
        </Button>
      </CenteredPage>
    )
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
          error={problem.errorOf('code')}
          type="text"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          className="text-center [&_input]:text-center [&_input]:text-2xl [&_input]:uppercase [&_input]:tracking-widest"
          placeholder={t('lobby.codeExample')}
          autoComplete="off"
          autoCapitalize="characters"
        />
        <Button type="submit" variant="primary" className="w-full">
          {t('lobby.join')}
        </Button>
      </form>

      {loaded && roomCreation === 'guests' && (
        <Button className="w-full" disabled={creating} onClick={() => void createRoom()}>
          {creating ? t('common.loading') : t('lobby.createRoom')}
        </Button>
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
    </CenteredPage>
  )
}
