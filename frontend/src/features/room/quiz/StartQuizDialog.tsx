import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuizSummary } from '@lectureflow/shared/quiz'
import { Dialog } from '../../../components/ui/Dialog'
import { Input } from '../../../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../../../components/ui/States'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { formatDate } from '../../../lib/format'
import { useRoomStore } from '../../../store/room'

export function StartQuizDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const startQuiz = useRoomStore((state) => state.startQuiz)
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setQuizzes((await api.get('/quizzes')).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const select = (quizId: string) => {
    void startQuiz(quizId)
    onClose()
  }

  const filtered = (quizzes ?? []).filter((q) => q.title.toLowerCase().includes(search.toLowerCase()))

  return (
    <Dialog title={t('room.quiz.selectQuiz')} onClose={onClose}>
      <Input
        data-autofocus
        type="search"
        label={t('room.quiz.searchQuiz')}
        hideLabel
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('room.quiz.searchQuiz')}
        className="mb-4"
      />
      {error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : !quizzes ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <EmptyState>{t(quizzes.length ? 'admin.quizzes.noMatch' : 'admin.quizzes.noQuizzes')}</EmptyState>
      ) : (
        <ul className="max-h-64 space-y-2 overflow-auto">
          {filtered.map((quiz) => (
            <li key={quiz.id}>
              <button
                type="button"
                onClick={() => select(quiz.id)}
                className="min-h-11 w-full rounded-lg border border-line px-4 py-3 text-left text-sm font-medium hover:border-primary-text hover:bg-primary-soft"
              >
                <span>{quiz.title}</span>
                <span className="ml-2 text-xs text-muted">{formatDate(quiz.updatedAt, i18n.language)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
