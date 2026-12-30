import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import type { RunSummary } from '@lectureflow/shared/quiz'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'

export function RunList() {
  const { t, i18n } = useTranslation()
  const [params] = useSearchParams()
  const quizId = params.get('quiz') ?? undefined
  const [runs, setRuns] = useState<(RunSummary & { questionCount: number })[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api
      .get('/runs', { params: { quizId } })
      .then((res) => current && setRuns(res.data))
      .catch((err) => current && setError(errorText(t, err)))
    return () => {
      current = false
    }
  }, [quizId, t])

  return (
    <div className="p-6">
      <h1 className="mb-4 text-2xl font-bold text-gray-900">{t('admin.results.title')}</h1>
      {quizId && (
        <p className="mb-4 text-sm text-gray-600">
          {t('admin.results.filtered')} ·{' '}
          <Link to="/admin/results" className="font-medium text-indigo-600 underline">
            {t('admin.results.all')}
          </Link>
        </p>
      )}
      {error && (
        <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      )}
      {!runs && !error && <Loader2 aria-label={t('common.loading')} className="h-6 w-6 animate-spin text-indigo-600" />}
      {runs?.length === 0 && (
        <p className="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">{t('admin.results.empty')}</p>
      )}
      <ul className="space-y-3">
        {runs?.map((run) => (
          <li key={run.id}>
            <Link
              to={`/admin/results/${run.id}`}
              className="block rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:shadow-md"
            >
              <span className="block break-words font-semibold text-gray-900">{run.title}</span>
              <span className="mt-1 block text-sm text-gray-500">
                {new Date(run.endedAt).toLocaleString(i18n.language)}
                {run.roomName && ` · ${t('admin.results.room', { name: run.roomName })}`}
                {' · '}
                {t('admin.quizzes.questionCount', { count: run.questionCount })}
                {' · '}
                {t('admin.results.participants', { count: run.participantCount })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
