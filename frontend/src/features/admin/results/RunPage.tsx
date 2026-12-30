import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Trash2 } from 'lucide-react'
import type { Run } from '@lectureflow/shared/quiz'
import { AnswerBar } from '../../../components/AnswerBar'
import { PageHeader } from '../../../components/PageHeader'
import { NumberResults, ScaleResults, WordCloud } from '../../../components/Results'
import { isGraded } from '@lectureflow/shared/questionTypes'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState, Spinner } from '../../../components/ui/States'
import { buttonClass } from '../../../components/ui/styles'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { formatDateTime, formatPercent } from '../../../lib/format'
import { confirm } from '../../../store/useConfirmStore'
import { OpenTextFeed } from '../../room/quiz/OpenTextFeed'
import { Explanation, QuestionBody } from '../../room/quiz/QuestionBody'

function RunQuestionCard({ number, question, results }: Run['questions'][number] & { number: number }) {
  const { t, i18n } = useTranslation()
  const graded = isGraded(question)
  const heading = t('room.quiz.questionNumber', { number })
  return (
    <section aria-label={heading}>
      <Card>
        <h2 className="mb-2 text-xs font-semibold uppercase text-muted">{heading}</h2>
        <QuestionBody question={question} number={number} />
        <p className="mt-3 text-sm text-muted">
          {t('admin.results.answered', { count: results.answered })}
          {graded && results.answered > 0 && (
            <>
              {' · '}
              {t('admin.results.correctShare', {
                percent: formatPercent((results.correct / results.answered) * 100, i18n.language),
              })}
            </>
          )}
        </p>
        {question.type === 'open_text' ? (
          <div className="mt-3">
            <OpenTextFeed answers={results.answers.map((text, i) => ({ id: String(i), text }))} />
          </div>
        ) : question.type === 'numeric' ? (
          <div className="mt-3">
            <NumberResults answers={results.answers} numeric={question.numeric} />
          </div>
        ) : question.type === 'scale' ? (
          <div className="mt-3">
            <ScaleResults scale={question.scale!} counts={results.counts} answered={results.answered} />
          </div>
        ) : question.type === 'word_cloud' ? (
          <div className="mt-3">
            <WordCloud controls answers={results.answers} />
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
      </Card>
    </section>
  )
}

export function RunPage() {
  const { t, i18n } = useTranslation()
  const { runId } = useParams()
  const navigate = useNavigate()
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setRun((await api.get<Run>(`/runs/${runId}`)).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [runId, t])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async () => {
    const message = t('admin.results.deleteConfirm')
    if (!(await confirm({ message, confirmLabel: t('common.delete'), danger: true }))) return
    try {
      await api.delete(`/runs/${runId}`)
      navigate('/admin/results')
    } catch (err) {
      setError(errorText(t, err))
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <Link to="/admin/results" className={buttonClass('link')}>
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {t('admin.results.title')}
      </Link>
      {error && run && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {!run && (error ? <ErrorState message={error} onRetry={() => void load()} /> : <Spinner />)}
      {run && (
        <>
          <PageHeader title={run.title}>
            <a href={`/api/runs/${run.id}/export?format=csv`} download className={buttonClass()}>
              <Download aria-hidden className="h-3.5 w-3.5" />
              {t('admin.results.export')}
            </a>
            <Button variant="danger" onClick={() => void remove()}>
              <Trash2 aria-hidden className="h-3.5 w-3.5" />
              {t('admin.results.delete')}
            </Button>
          </PageHeader>
          <p className="text-sm text-muted">
            {[
              formatDateTime(run.endedAt, i18n.language),
              run.roomName && t('admin.results.room', { name: run.roomName }),
              t('admin.results.participants', { count: run.participantCount }),
              !run.quizId && t('admin.results.quizDeleted'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {run.questions.map((entry, i) => (
            <RunQuestionCard key={i} number={i + 1} {...entry} />
          ))}
        </>
      )}
    </div>
  )
}
