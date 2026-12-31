import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import type { RunSummary } from '@lectureflow/shared/quiz'
import { PageHeader } from '../../../components/PageHeader'
import { EmptyState, ErrorState, Spinner } from '../../../components/ui/States'
import { buttonClass } from '../../../components/ui/styles'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { formatDateTime } from '../../../lib/format'

export function RunList() {
  const { t, i18n } = useTranslation()
  const [params] = useSearchParams()
  const quizId = params.get('quiz') ?? undefined
  const [runs, setRuns] = useState<(RunSummary & { questionCount: number })[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    setRuns(null)
    try {
      setRuns((await api.get('/runs', { params: { quizId } })).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [quizId, t])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title={t('admin.results.title')} />
      {quizId && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          {t('admin.results.filtered')}
          <Link to="/admin/results" className={buttonClass('link')}>
            {t('admin.results.all')}
          </Link>
        </p>
      )}
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!runs && !error && <Spinner />}
      {runs?.length === 0 && <EmptyState>{t('admin.results.empty')}</EmptyState>}
      <ul className="space-y-3">
        {runs?.map((run) => (
          <li key={run.id}>
            <Link
              to={`/admin/results/${run.id}`}
              className="block rounded-xl border border-line bg-surface p-4 shadow-sm transition hover:bg-subtle"
            >
              <span className="block break-words font-semibold">{run.title}</span>
              <span className="mt-1 block text-sm text-muted">
                {[
                  formatDateTime(run.endedAt, i18n.language),
                  run.roomName && t('admin.results.room', { name: run.roomName }),
                  t('admin.quizzes.questionCount', { count: run.questionCount }),
                  t('admin.results.participants', { count: run.participantCount }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
