import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { ChartColumn, Copy, Download, Loader2, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react'
import type { QuizSummary } from '@lectureflow/shared/quiz'
import api from '../../lib/api'
import { errorText } from '../../lib/errorText'
import { useToastStore } from '../../store/useToastStore'

const action =
  'flex items-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50'

export function QuizList() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const showNotice = useToastStore((state) => state.showNotice)
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchQuizzes = useCallback(async () => {
    try {
      setQuizzes((await api.get<QuizSummary[]>('/quizzes')).data)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setLoading(false)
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

  const remove = (quiz: QuizSummary) => {
    if (!window.confirm(t('admin.quizzes.deleteConfirm', { title: quiz.title }))) return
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
      const invalid = err instanceof SyntaxError || (isAxiosError(err) && err.response?.status === 400)
      setError(invalid ? t('admin.quizzes.importInvalid') : errorText(t, err))
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        <span className="ml-2 text-gray-600">{t('common.loading')}</span>
      </div>
    )
  }

  const found = quizzes.filter((quiz) => quiz.title.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.quizzes.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <label className={`${action} cursor-pointer bg-white px-4 py-2 focus-within:ring-2 focus-within:ring-indigo-300`}>
            <Upload className="h-4 w-4" />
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
          <button
            onClick={() => navigate('/admin/quizzes/new')}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {t('admin.quizzes.create')}
          </button>
        </div>
      </div>

      <div className="relative mb-2 max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('room.quiz.searchQuiz')}
          aria-label={t('room.quiz.searchQuiz')}
          className="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>
      <p className="mb-4 text-xs text-gray-500">{t('admin.quizzes.exportHint')}</p>

      {error && (
        <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      )}

      {found.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-500">{t(quizzes.length ? 'admin.quizzes.noMatch' : 'admin.quizzes.noQuizzes')}</p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.map((quiz) => (
            <li
              key={quiz.id}
              className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md"
            >
              <h2 className="break-words text-lg font-semibold text-gray-800">{quiz.title}</h2>
              <p className="mt-1 text-sm text-gray-500">
                {t('admin.quizzes.questionCount', { count: quiz.questionCount })}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                {t('admin.quizzes.changed', { date: new Date(quiz.updatedAt).toLocaleDateString(i18n.language) })}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => navigate(`/admin/quizzes/${quiz.id}/edit`)} className={action}>
                  <Pencil className="h-3.5 w-3.5" />
                  {t('admin.quizzes.edit')}
                </button>
                <button onClick={() => navigate(`/admin/results?quiz=${quiz.id}`)} className={action}>
                  <ChartColumn className="h-3.5 w-3.5" />
                  {t('admin.results.title')}
                </button>
                <button onClick={() => duplicate(quiz)} className={action}>
                  <Copy className="h-3.5 w-3.5" />
                  {t('admin.quizzes.copy')}
                </button>
                <a href={`/api/quizzes/${quiz.id}/export`} download className={action}>
                  <Download className="h-3.5 w-3.5" />
                  {t('admin.quizzes.export')}
                </a>
                <button
                  onClick={() => remove(quiz)}
                  className="flex items-center gap-1 rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('admin.quizzes.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
