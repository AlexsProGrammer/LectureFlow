import { useCallback, useEffect, useId, useState, lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ListOrdered, Zap } from 'lucide-react'
import type { Quiz, QuizSummary } from '@lectureflow/shared/quiz'
import { Button, IconButton } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { Input } from '../../../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../../../components/ui/States'
import { TagFilter } from '../../../components/TagFilter'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { formatDate } from '../../../lib/format'
import { useRoomStore } from '../../../store/room'

// The editor and its checks are only needed for a spontaneous question.
const AdhocDialog = lazy(async () => ({ default: (await import('./AdhocDialog')).AdhocDialog }))

const row = 'min-h-11 w-full min-w-0 rounded-lg border border-line px-4 py-3 text-left text-sm font-medium hover:border-primary-text hover:bg-primary-soft'

/** A whole quiz, one of its questions, or a new question made up on the spot. */
export function StartQuizDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const startQuiz = useRoomStore((state) => state.startQuiz)
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [shuffle, setShuffle] = useState(false)
  /** The quiz whose questions are listed. */
  const [opened, setOpened] = useState<Quiz | null>(null)
  const [adhoc, setAdhoc] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ids = useId()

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

  const select = (quizId: string, questionId?: string) => {
    void startQuiz(quizId, { questionId, shuffle })
    onClose()
  }

  const open = async (quizId: string) => {
    setError(null)
    try {
      setOpened((await api.get<Quiz>(`/quizzes/${quizId}`)).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }

  const needle = search.trim().toLowerCase()
  const filtered = (quizzes ?? []).filter(
    (quiz) =>
      (!tag || quiz.tags.includes(tag)) && [quiz.title, ...quiz.tags].some((text) => text.toLowerCase().includes(needle)),
  )

  if (adhoc) {
    return (
      <Suspense fallback={null}>
        <AdhocDialog onClose={onClose} />
      </Suspense>
    )
  }

  return (
    <Dialog title={t('room.quiz.selectQuiz')} onClose={onClose}>
      <label className="mb-3 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} />
        {t('room.quiz.shuffle')}
      </label>
      {opened ? (
        <>
          <Button variant="link" onClick={() => setOpened(null)}>
            <ArrowLeft aria-hidden className="h-4 w-4" />
            {t('common.back')}
          </Button>
          <p className="mb-2 break-words font-semibold">{opened.title}</p>
          <ul tabIndex={0} className="max-h-64 space-y-2 overflow-auto">
            {opened.questions.map((question, i) => (
              <li key={question.id}>
                <button type="button" onClick={() => select(opened.id, question.id)} className={row}>
                  <span className="line-clamp-2 break-words">
                    {i + 1}
                    {'. '}
                    {question.content}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <Button className="mb-3 w-full" onClick={() => setAdhoc(true)}>
            <Zap aria-hidden className="h-4 w-4" />
            {t('room.quiz.adhoc.button')}
          </Button>
          <Input
            data-autofocus
            type="search"
            label={t('room.quiz.searchQuiz')}
            hideLabel
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('room.quiz.searchQuiz')}
            className="mb-3"
          />
          <TagFilter tags={(quizzes ?? []).flatMap((quiz) => quiz.tags)} active={tag} onChange={setTag} />
        </>
      )}
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {opened || error ? null : !quizzes ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <EmptyState>{t(quizzes.length ? 'admin.quizzes.noMatch' : 'admin.quizzes.noQuizzes')}</EmptyState>
      ) : (
        <ul tabIndex={0} className="max-h-64 space-y-2 overflow-auto">
          {filtered.map((quiz) => (
            <li key={quiz.id} className="flex items-center gap-1">
              <button type="button" onClick={() => select(quiz.id)} className={row}>
                <span id={`${ids}-${quiz.id}`} className="break-words">
                  {quiz.title}
                </span>
                <span className="ml-2 text-xs text-muted">{formatDate(quiz.updatedAt, i18n.language)}</span>
              </button>
              <IconButton
                label={t('room.quiz.singleQuestion')}
                aria-describedby={`${ids}-${quiz.id}`}
                onClick={() => void open(quiz.id)}
              >
                <ListOrdered aria-hidden size={18} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
