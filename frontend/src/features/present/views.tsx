/** The views a projector can show. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { BarChart3, Check, HelpCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { ChatMessage, Poll } from '@lectureflow/shared/events'
import { LazyRichText } from '../../components/LazyRichText'
import { NumberResults, ScaleResults, WordCloud } from '../../components/Results'
import { formatPercent } from '../../lib/format'
import { groupCode, joinLink } from '../../lib/roomCode'
import { openQuestions } from './openQuestions'
import type { QuizView } from '../../store/room/quiz'

/** How many of the newest questions there are room for. */
const QUESTIONS_SHOWN = 5

export function JoinView({ code, participants }: { code: string; participants: number | null }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-center gap-[2em] text-center">
      {/* Dark on white with a margin, in dark mode too, or some cameras cannot read it. */}
      <QRCodeSVG
        value={joinLink(code)}
        marginSize={4}
        bgColor="#ffffff"
        fgColor="#000000"
        role="img"
        aria-label={t('share.qr')}
        className="aspect-square h-auto w-[min(13em,60vh)] max-w-full shrink-0 rounded-[0.3em]"
      />
      <div className="min-w-0">
        <p className="text-[1.2em] text-muted">{t('present.joinAt')}</p>
        <p className="text-[1.6em] font-semibold">{window.location.host}</p>
        <p className="mt-[0.5em] whitespace-nowrap font-mono text-[3em] font-bold tracking-wider text-primary-text">
          {groupCode(code)}
        </p>
        {participants !== null && <p className="text-[1.2em] text-muted">{t('room.participants', { count: participants })}</p>}
      </div>
    </div>
  )
}

/** A bar that fills with the share of the votes. */
function Share({ percent, correct, animate, index = 0 }: { percent: number; correct?: boolean; animate?: boolean; index?: number }) {
  return (
    <span
      aria-hidden
      className={`absolute inset-y-0 left-0 ${correct ? 'bg-green-600/30' : 'bg-primary/25'} ${animate ? 'lf-bar-reveal' : ''}`}
      style={{ width: `${percent}%`, ...(animate ? ({ '--i': index } as CSSProperties) : undefined) }}
    />
  )
}

function Count({ count, percent, animate, index = 0 }: { count: number; percent: number; animate?: boolean; index?: number }) {
  const { i18n } = useTranslation()
  return (
    <span
      style={animate ? ({ '--i': index } as CSSProperties) : undefined}
      className={`relative shrink-0 whitespace-nowrap font-bold tabular-nums ${animate ? 'lf-fade-up' : ''}`}
    >
      {formatPercent(percent, i18n.language)} <span className="font-normal text-muted">({count})</span>
    </span>
  )
}

const rows = (several: boolean) => `mt-[0.8em] grid gap-[0.4em] ${several ? 'grid-cols-2' : 'grid-cols-1'}`
const row = 'relative flex min-w-0 items-center gap-[0.6em] overflow-hidden rounded-[0.4em] border-2 px-[0.6em] py-[0.35em]'

export function QuizOnScreen({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const question = quiz.question
  if (!question) {
    return (
      <div className="text-center">
        <p className="text-[2.5em] font-bold text-success">{t('room.quiz.quizEnded')}</p>
        <p className="mt-[0.3em] text-[1.5em]">{quiz.title}</p>
      </div>
    )
  }
  const { solution, counts } = quiz
  const percent = (count: number) => (quiz.answered ? Math.min(100, Math.round((count / quiz.answered) * 100)) : 0)

  return (
    <div>
      <div className="font-semibold">
        <LazyRichText text={question.content} />
      </div>
      {question.media && (
        <img
          src={question.media.url}
          width={question.media.width}
          height={question.media.height}
          alt={question.imageAlt || t('room.quiz.imageOf', { number: quiz.index + 1 })}
          className="mx-auto mt-[0.6em] h-auto max-h-[min(12em,40vh)] w-auto max-w-full rounded-[0.3em]"
        />
      )}
      {question.options.length > 0 && (
        <ol className={rows(question.options.length > 5)}>
          {question.options.map((option, i) => {
            const correct = !!solution?.correctOptionIds.includes(option.id)
            const graded = !!solution && solution.correctOptionIds.length > 0
            const count = counts?.[option.id] ?? 0
            const revealed = !!counts
            return (
              <li
                key={option.id}
                className={`${row} ${
                  correct
                    ? 'border-green-600 bg-success-soft'
                    : graded
                      ? 'border-line bg-surface opacity-70'
                      : 'border-line bg-surface'
                }`}
              >
                {revealed && <Share percent={percent(count)} correct={correct} animate index={i} />}
                <span
                  className={`relative inline-flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center rounded-full text-[0.85em] font-bold ${
                    correct ? 'bg-green-600 text-white' : 'bg-subtle text-primary-text'
                  }`}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="relative min-w-0 flex-1">
                  <LazyRichText text={option.text} inline />
                </span>
                {correct && (
                  <span style={{ '--i': i } as CSSProperties} className="lf-correct-pop relative shrink-0 text-success">
                    <Check aria-hidden className="h-[1.3em] w-[1.3em]" strokeWidth={3} />
                    <span className="sr-only">{t('room.quiz.result.correct')}</span>
                  </span>
                )}
                {revealed && <Count count={count} percent={percent(count)} animate index={i} />}
              </li>
            )
          })}
        </ol>
      )}
      {solution?.explanation && (
        <div className="lf-fade-up mt-[0.8em] rounded-[0.4em] bg-primary-soft px-[0.7em] py-[0.45em] text-[0.85em]">
          <LazyRichText text={solution.explanation} />
        </div>
      )}
      {question.type === 'scale' && (
        <div className="mt-[0.8em]">
          {counts ? (
            <ScaleResults scale={question.scale!} counts={counts} answered={quiz.answered} />
          ) : (
            <p className="flex flex-wrap items-center justify-center gap-[0.6em]">
              <span className="text-muted">{question.scale!.minLabel}</span>
              <span className="font-bold tabular-nums">
                {'1 – '}
                {question.scale!.max}
              </span>
              <span className="text-muted">{question.scale!.maxLabel}</span>
            </p>
          )}
        </div>
      )}
      {solution && (question.type === 'numeric' || question.type === 'word_cloud') && (
        <div className="mt-[0.8em]">
          {question.type === 'numeric' ? (
            <NumberResults answers={(quiz.openAnswers ?? []).map((a) => a.text)} numeric={solution.numeric} />
          ) : (
            <WordCloud answers={(quiz.openAnswers ?? []).map((a) => a.text)} />
          )}
        </div>
      )}
      {question.type === 'open_text' && (
        <ul className={rows((quiz.openAnswers?.length ?? 0) > 5)}>
          {quiz.openAnswers?.map((answer) => (
            <li key={answer.id} className="min-w-0 whitespace-pre-wrap rounded-[0.4em] border-2 border-line bg-surface px-[0.6em] py-[0.35em]">
              {answer.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PollOnScreen({ poll, showResults = false }: { poll: Poll; showResults?: boolean }) {
  const { t } = useTranslation()
  const visible = poll.counts !== null && (poll.closed || poll.showResults === 'live' || showResults)
  // Trigger the staggered entrance animation only when transitioning hidden -> visible.
  const wasVisible = useRef(visible)
  const [animating, setAnimating] = useState(visible)
  useEffect(() => {
    if (visible && !wasVisible.current) {
      setAnimating(true)
      const timer = setTimeout(() => setAnimating(false), 1200)
      wasVisible.current = true
      return () => clearTimeout(timer)
    }
    if (!visible) {
      setAnimating(false)
      wasVisible.current = false
    }
    wasVisible.current = visible
  }, [visible])

  return (
    <div>
      <p className="text-[1.4em] font-semibold">{poll.question}</p>
      <ul className={rows(poll.options.length > 5)}>
        {poll.options.map(({ id, text }, i) => {
          const count = poll.counts?.[id] ?? 0
          const percent = poll.total ? Math.round((count / poll.total) * 100) : 0
          return (
            <li key={id} className={`${row} border-line bg-surface`}>
              {visible && (
                <span
                  aria-hidden
                  className={`absolute inset-y-0 left-0 bg-primary/25 ${
                    animating ? 'lf-bar-reveal' : 'transition-[width] duration-300 ease-out'
                  }`}
                  style={{ width: `${percent}%`, ...(animating ? ({ '--i': i } as CSSProperties) : undefined) }}
                />
              )}
              <span className="relative inline-flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center rounded-full bg-subtle text-[0.85em] font-bold text-primary-text">
                {String.fromCharCode(65 + i)}
              </span>
              <span className="relative min-w-0 flex-1">{text}</span>
              {visible && <Count count={count} percent={percent} animate={animating} index={i} />}
            </li>
          )
        })}
      </ul>
      <p className="mt-[0.6em] text-muted">
        {visible && poll.total !== null
          ? t('room.poll.votes', { count: poll.total })
          : poll.closed
            ? t('room.poll.closed')
            : t('present.votingOpen')}
      </p>
    </div>
  )
}

export function QuizEmptyOnScreen() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-[0.6em] text-center text-muted">
      <HelpCircle aria-hidden className="h-[2.2em] w-[2.2em] opacity-60" />
      <p className="text-[1.4em] font-medium">{t('present.noQuiz')}</p>
    </div>
  )
}

export function PollEmptyOnScreen() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-[0.6em] text-center text-muted">
      <BarChart3 aria-hidden className="h-[2.2em] w-[2.2em] opacity-60" />
      <p className="text-[1.4em] font-medium">{t('present.noPoll')}</p>
    </div>
  )
}

export function ChatOnScreen({ messages, picked }: { messages: ChatMessage[]; picked?: ChatMessage }) {
  const { t } = useTranslation()
  if (picked) return <p className="whitespace-pre-wrap text-center text-[1.8em] font-medium">{picked.text}</p>
  const questions = openQuestions(messages).slice(0, QUESTIONS_SHOWN)
  if (!questions.length) return <p className="text-center text-muted">{t('room.chatwall.noneOpen')}</p>
  return (
    <ul className="space-y-[0.5em] text-[1.2em]">
      {questions.map((question) => (
        <li key={question.id} className="whitespace-pre-wrap rounded-[0.4em] border-2 border-line bg-surface px-[0.6em] py-[0.35em]">
          {question.text}
        </li>
      ))}
    </ul>
  )
}
