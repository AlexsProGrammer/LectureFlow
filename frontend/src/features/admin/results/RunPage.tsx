import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Download, Loader2, Trash2 } from 'lucide-react'
import type { Run } from '@lectureflow/shared/quiz'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { AnswerBar } from '../../../components/AnswerBar'
import { OpenTextFeed } from '../../room/quiz/OpenTextFeed'
import { Explanation, QuestionBody } from '../../room/quiz/QuestionBody'

const action =
  'flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50'

function RunQuestionCard({ number, question, results }: Run['questions'][number] & { number: number }) {
  const { t } = useTranslation()
  const graded = question.correctOptionIds.length > 0
  return (
    <section aria-label={`${t('room.quiz.question')} ${number}`} className="rounded-2xl bg-white p-6 shadow-sm">
      <p className="mb-2 text-xs font-semibold uppercase text-gray-400">
        {t('room.quiz.question')} {number}
      </p>
      <QuestionBody question={question} />
      <p className="mt-3 text-sm text-gray-500">
        {t('admin.results.answered', { count: results.answered })}
        {graded && results.answered > 0 && (
          <> · {t('admin.results.correctShare', { percent: Math.round((results.correct / results.answered) * 100) })}</>
        )}
      </p>
      {question.type === 'open_text' ? (
        <div className="mt-3">
          <OpenTextFeed answers={results.answers.map((text, i) => ({ id: String(i), text }))} />
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {question.options.map((option) => (
            <AnswerBar
              key={option.id}
              text={option.text}
              count={results.counts[option.id] ?? 0}
              answered={results.answered}
              correct={question.correctOptionIds.includes(option.id)}
            />
          ))}
        </div>
      )}
      <Explanation text={question.explanation} />
    </section>
  )
}

export function RunPage() {
  const { t, i18n } = useTranslation()
  const { runId } = useParams()
  const navigate = useNavigate()
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    api
      .get<Run>(`/runs/${runId}`)
      .then((res) => current && setRun(res.data))
      .catch((err) => current && setError(errorText(t, err)))
    return () => {
      current = false
    }
  }, [runId, t])

  const remove = async () => {
    if (!window.confirm(t('admin.results.deleteConfirm'))) return
    try {
      await api.delete(`/runs/${runId}`)
      navigate('/admin/results')
    } catch (err) {
      setError(errorText(t, err))
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <Link to="/admin/results" className="text-sm font-medium text-indigo-600 underline">
        {t('admin.results.title')}
      </Link>
      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      )}
      {!run && !error && <Loader2 aria-label={t('common.loading')} className="h-6 w-6 animate-spin text-indigo-600" />}
      {run && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-bold text-gray-900">{run.title}</h1>
              <p className="text-sm text-gray-500">
                {new Date(run.endedAt).toLocaleString(i18n.language)}
                {run.roomName && ` · ${t('admin.results.room', { name: run.roomName })}`}
                {' · '}
                {t('admin.results.participants', { count: run.participantCount })}
              </p>
              {!run.quizId && <p className="text-sm text-gray-500">{t('admin.results.quizDeleted')}</p>}
            </div>
            <div className="flex gap-2">
              <a href={`/api/runs/${run.id}/export?format=csv`} download className={action}>
                <Download className="h-3.5 w-3.5" />
                {t('admin.results.export')}
              </a>
              <button onClick={() => void remove()} className={`${action} border-red-300 text-red-600 hover:bg-red-50`}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('admin.results.delete')}
              </button>
            </div>
          </div>
          {run.questions.map((entry, i) => (
            <RunQuestionCard key={i} number={i + 1} {...entry} />
          ))}
        </>
      )}
    </div>
  )
}
