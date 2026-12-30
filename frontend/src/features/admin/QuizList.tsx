import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChartColumn, Copy, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import type { QuizSummary } from '@lectureflow/shared/quiz'
import { PageHeader } from '../../components/PageHeader'
import { TagFilter } from '../../components/TagFilter'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { buttonClass } from '../../components/ui/styles'
import api, { isApiError } from '../../lib/api'
import { errorText } from '../../lib/errorText'
import { formatDate } from '../../lib/format'
import { confirm } from '../../store/useConfirmStore'
import { useToastStore } from '../../store/useToastStore'

export function QuizList() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const showNotice = useToastStore((state) => state.showNotice)
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fetchQuizzes = useCallback(async () => {
    try {
      setQuizzes((await api.get<QuizSummary[]>('/quizzes')).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    void fetchQuizzes()
  }, [fetchQuizzes])

  /** Runs a change and shows the list as it is afterwards. */
  const run = async (change: () => Promise<unknown>) => {
    setError(null)
    try {
      await change()
    } catch (err) {
      setError(errorText(t, err))
    }
    await fetchQuizzes()
  }

  const remove = async (quiz: QuizSummary) => {
    const message = t('admin.quizzes.deleteConfirm', { title: quiz.title })
    if (!(await confirm({ message, confirmLabel: t('common.delete'), danger: true }))) return
    void run(() => api.delete(`/quizzes/${quiz.id}`))
  }

  const duplicate = (quiz: QuizSummary) => void run(() => api.post(`/quizzes/${quiz.id}/duplicate`))

  const importFile = async (file: File) => {
    setError(null)
    try {
      await api.post('/quizzes/import', JSON.parse(await file.text()))
      showNotice('admin.quizzes.imported')
      await fetchQuizzes()
    } catch (err) {
      // A file that is not JSON, or not a quiz of a known version.
      const invalid = err instanceof SyntaxError || (isApiError(err) && err.response?.status === 400)
      setError(invalid ? t('admin.quizzes.importInvalid') : errorText(t, err))
    }
  }

  const needle = search.trim().toLowerCase()
  // A tag whose last quiz is gone must not keep the list empty.
  const activeTag = quizzes?.some((quiz) => quiz.tags.includes(tag!)) ? tag : null
  const found = (quizzes ?? []).filter(
    (quiz) =>
      (!activeTag || quiz.tags.includes(activeTag)) &&
      [quiz.title, ...quiz.tags].some((text) => text.toLowerCase().includes(needle)),
  )

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title={t('admin.quizzes.title')}>
        <label className={buttonClass('secondary', 'cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-primary-text')}>
          <Upload aria-hidden className="h-4 w-4" />
          {t('admin.quizzes.import')}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void importFile(file)
            }}
          />
        </label>
        <Button variant="primary" onClick={() => navigate('/admin/quizzes/new')}>
          <Plus aria-hidden className="h-4 w-4" />
          {t('admin.quizzes.create')}
        </Button>
      </PageHeader>

      <Input
        type="search"
        label={t('room.quiz.searchQuiz')}
        hideLabel
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('room.quiz.searchQuiz')}
        className="mb-2 max-w-sm"
      />
      <p className="mb-4 text-xs text-muted">{t('admin.quizzes.exportHint')}</p>
      <TagFilter tags={(quizzes ?? []).flatMap((quiz) => quiz.tags)} active={activeTag} onChange={setTag} />

      {error && quizzes && <p role="alert" className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}

      {!quizzes ? (
        error ? (
          <ErrorState
            message={error}
            onRetry={() => {
              setError(null)
              void fetchQuizzes()
            }}
          />
        ) : (
          <Spinner />
        )
      ) : found.length === 0 ? (
        <EmptyState>{t(quizzes.length ? 'admin.quizzes.noMatch' : 'admin.quizzes.noQuizzes')}</EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {found.map((quiz) => (
            <li key={quiz.id} className="min-w-0">
              <Card className="h-full">
                <h2 className="break-words text-lg font-semibold">{quiz.title}</h2>
                {quiz.tags.length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-1">
                    {quiz.tags.map((name) => (
                      <Badge key={name}>{name}</Badge>
                    ))}
                  </p>
                )}
                <p className="mt-1 text-sm text-muted">{t('admin.quizzes.questionCount', { count: quiz.questionCount })}</p>
                <p className="mt-1 text-xs text-muted">
                  {t('admin.quizzes.changed', { date: formatDate(quiz.updatedAt, i18n.language) })}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button onClick={() => navigate(`/admin/quizzes/${quiz.id}/edit`)}>
                    <Pencil aria-hidden className="h-3.5 w-3.5" />
                    {t('admin.quizzes.edit')}
                  </Button>
                  <Button onClick={() => navigate(`/admin/results?quiz=${quiz.id}`)}>
                    <ChartColumn aria-hidden className="h-3.5 w-3.5" />
                    {t('admin.results.title')}
                  </Button>
                  <Button onClick={() => duplicate(quiz)}>
                    <Copy aria-hidden className="h-3.5 w-3.5" />
                    {t('admin.quizzes.copy')}
                  </Button>
                  <a href={`/api/quizzes/${quiz.id}/export`} download className={buttonClass()}>
                    <Download aria-hidden className="h-3.5 w-3.5" />
                    {t('admin.quizzes.export')}
                  </a>
                  <Button variant="danger" onClick={() => void remove(quiz)}>
                    <Trash2 aria-hidden className="h-3.5 w-3.5" />
                    {t('admin.quizzes.delete')}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
