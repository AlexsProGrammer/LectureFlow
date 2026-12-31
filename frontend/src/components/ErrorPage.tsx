import { useTranslation } from 'react-i18next'
import { CenteredPage } from './CenteredPage'
import { Button } from './ui/Button'

/** Instead of a white page: after a crash, or when a part of the app could not be loaded. */
export function ErrorPage() {
  const { t } = useTranslation()
  return (
    <CenteredPage>
      <h1 className="text-center text-2xl font-bold">{t('errors.UNKNOWN')}</h1>
      <p role="alert" className="text-center text-muted">
        {t('common.reloadHint')}
      </p>
      <Button variant="primary" className="w-full" onClick={() => window.location.reload()}>
        {t('common.reload')}
      </Button>
    </CenteredPage>
  )
}
