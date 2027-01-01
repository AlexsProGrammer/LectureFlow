import { memo, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, CheckCircle, Copy, Trash2 } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { hasOptions, QUESTION_TYPES, type QuestionType } from '@lectureflow/shared/questionTypes'
import { LazyRichText } from '../../../components/LazyRichText'
import { IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { confirm } from '../../../store/useConfirmStore'
import { newOption, type DraftQuestion, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { ImageField } from './ImageField'
import { OptionList } from './OptionList'
import { TypeSettings } from './TypeSettings'
import { input, label } from './styles'

export interface QuestionActions {
  change: (key: string, change: (question: DraftQuestion) => DraftQuestion) => void
  move: (key: string, by: -1 | 1) => void
  duplicate: (key: string) => void
  remove: (key: string) => void
  uploading: (running: boolean) => void
}

interface QuestionCardProps {
  question: DraftQuestion
  index: number
  total: number
  problems: Problems
  actions: QuestionActions
  /** A spontaneous question: no list to move it in, no preview, and pasting adds the image. */
  single?: boolean
}

function Preview({ question }: { question: DraftQuestion }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 text-sm">
      {question.content.trim() ? (
        <div className="text-base font-medium">
          <LazyRichText text={question.content} />
        </div>
      ) : (
        <p className="text-muted">{t('admin.quizEditor.previewEmpty')}</p>
      )}
      {question.media && (
        <img
          src={question.media.url}
          width={question.media.width}
          height={question.media.height}
          alt={question.imageAlt || t('admin.quizEditor.image')}
          className="h-auto max-h-48 w-auto max-w-full rounded-lg border border-line"
        />
      )}
      {question.options.map((option) => {
        const correct = question.correctOptionIds.includes(option.id)
        return (
          <div
            key={option.id}
            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
              correct ? 'border-green-600 bg-success-soft' : 'border-line'
            }`}
          >
            <LazyRichText text={option.text} inline />
            {correct && (
              <CheckCircle role="img" aria-label={t('room.quiz.result.correct')} className="h-4 w-4 shrink-0 text-success" />
            )}
          </div>
        )
      })}
      {question.explanation.trim() && (
        <div className="rounded-lg bg-primary-soft px-3 py-2">
          <LazyRichText text={question.explanation} />
        </div>
      )}
    </div>
  )
}

export const QuestionCard = memo(function QuestionCard({
  question,
  index,
  total,
  problems,
  actions,
  single,
}: QuestionCardProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const path = `questions.${index}`
  const id = useId()
  const change = (update: (q: DraftQuestion) => DraftQuestion) => actions.change(question.key, update)

  // A marked field has to be visible, also on a phone that shows the preview.
  const invalid = Object.keys(problems).some((key) => key.startsWith(`${path}.`))
  useEffect(() => {
    if (invalid) setTab('edit')
  }, [invalid, problems])

  const changeType = async (type: QuestionType) => {
    const hasText = question.options.some((option) => option.text.trim())
    // True/false brings its own two options.
    if ((type === 'true_false' || !hasOptions(type)) && hasText && question.type !== 'true_false') {
      const message = t('admin.quizEditor.typeChangeConfirm')
      if (!(await confirm({ message, confirmLabel: t('common.continue'), danger: true }))) return
    }
    change((q) => {
      if (!hasOptions(type)) return { ...q, type, options: [], correctOptionIds: [] }
      if (type === 'true_false') {
        const options = ['trueOption', 'falseOption'].map((key) => ({ ...newOption(), text: t(`admin.quizEditor.${key}`) }))
        return { ...q, type, options, correctOptionIds: [] }
      }
      return {
        ...q,
        type,
        // The texts of true/false are of no use elsewhere.
        options: q.options.length && q.type !== 'true_false' ? q.options : [newOption(), newOption()],
        correctOptionIds:
          q.type === 'true_false' ? [] : type === 'single_choice' ? q.correctOptionIds.slice(0, 1) : q.correctOptionIds,
      }
    })
  }

  const heading = t('room.quiz.questionNumber', { number: index + 1 })
  const contentProblem = problems[`${path}.content`]
  const explanationProblem = problems[`${path}.explanation`]
  const timeLimitProblem = problems[`${path}.timeLimitSeconds`]
  const TIME_PRESETS = [10, 30, 60, 120] as const
  const action = (name: string, icon: React.ReactNode, run: () => void, disabled = false) => (
    <IconButton label={t(name)} onClick={run} disabled={disabled}>
      {icon}
    </IconButton>
  )

  return (
    <section aria-label={heading} className="mb-6">
      <Card>
      {!single && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-fg-soft">{heading}</h2>
        <div className="flex gap-1">
          {action('admin.quizEditor.moveUp', <ArrowUp aria-hidden className="h-4 w-4" />, () => actions.move(question.key, -1), index === 0)}
          {action('admin.quizEditor.moveDown', <ArrowDown aria-hidden className="h-4 w-4" />, () => actions.move(question.key, 1), index === total - 1)}
          {action('admin.quizEditor.duplicateQuestion', <Copy aria-hidden className="h-4 w-4" />, () => actions.duplicate(question.key), total >= LIMITS.quizQuestions)}
          {action('admin.quizEditor.removeQuestion', <Trash2 aria-hidden className="h-4 w-4 text-danger" />, () => actions.remove(question.key))}
        </div>
      </div>
      )}

      {/* Phones switch between the two, large screens show both. */}
      <div className={single ? 'hidden' : 'mb-3 flex gap-2 lg:hidden'}>
        {(['edit', 'preview'] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className="min-h-11 rounded-lg px-4 text-sm font-medium text-muted aria-pressed:bg-primary-soft aria-pressed:text-primary-text"
          >
            {t(`admin.quizEditor.${name}`)}
          </button>
        ))}
      </div>

      <div className={single ? undefined : 'grid gap-6 lg:grid-cols-2'}>
        <div className={tab === 'edit' ? 'min-w-0' : 'hidden min-w-0 lg:block'}>
          <label className="mb-3 block">
            <span className={label}>{t('admin.quizEditor.questionType')}</span>
            <select value={question.type} onChange={(e) => void changeType(e.target.value as QuestionType)} className={input}>
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`admin.quizEditor.types.${type}`)}
                </option>
              ))}
            </select>
          </label>

          <div className="mb-3">
            <label className="block">
              <span className={label}>{t('admin.quizEditor.questionContent')}</span>
              <textarea
                value={question.content}
                onChange={(e) => change((q) => ({ ...q, content: e.target.value }))}
                maxLength={LIMITS.questionContent}
                aria-invalid={!!contentProblem}
                aria-describedby={contentProblem && `${id}-content`}
                rows={4}
                className={input}
              />
            </label>
            <FieldProblem problem={contentProblem} id={`${id}-content`} />
          </div>

          {hasOptions(question.type) && (
            <OptionList question={question} path={path} problems={problems} onChange={change} />
          )}
          <TypeSettings question={question} path={path} problems={problems} onChange={change} />

          <div className="mb-3">
            <label className="block">
              <span className={label}>{t('admin.quizEditor.explanation')}</span>
              <textarea
                value={question.explanation}
                onChange={(e) => change((q) => ({ ...q, explanation: e.target.value }))}
                maxLength={LIMITS.explanation}
                aria-invalid={!!explanationProblem}
                aria-describedby={explanationProblem && `${id}-explanation`}
                rows={2}
                className={input}
              />
            </label>
            <FieldProblem problem={explanationProblem} id={`${id}-explanation`} />
          </div>

          <div className="mb-3">
            <label className="block">
              <span className={label}>{t('admin.quizEditor.timeLimit')}</span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={LIMITS.timeLimitMin}
                  max={LIMITS.timeLimitMax}
                  step={1}
                  placeholder={t('admin.quizEditor.timeLimitNone')}
                  value={question.timeLimitSeconds ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim()
                    const parsed = raw === '' ? null : Number(raw)
                    change((q) => ({
                      ...q,
                      timeLimitSeconds: parsed !== null && Number.isFinite(parsed) ? Math.round(parsed) : null,
                    }))
                  }}
                  aria-invalid={!!timeLimitProblem}
                  aria-describedby={timeLimitProblem && `${id}-timeLimit`}
                  className={`${input} max-w-36`}
                />
                <div className="flex flex-wrap gap-1" role="group" aria-label={t('admin.quizEditor.timeLimit')}>
                  <button
                    type="button"
                    aria-pressed={question.timeLimitSeconds === null}
                    onClick={() => change((q) => ({ ...q, timeLimitSeconds: null }))}
                    className="min-h-9 rounded-md border border-line px-2.5 text-xs font-medium text-muted hover:bg-subtle aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-text"
                  >
                    {t('admin.quizEditor.timeLimitOff')}
                  </button>
                  {TIME_PRESETS.map((secs) => (
                    <button
                      key={secs}
                      type="button"
                      aria-pressed={question.timeLimitSeconds === secs}
                      onClick={() => change((q) => ({ ...q, timeLimitSeconds: secs }))}
                      className="min-h-9 rounded-md border border-line px-2.5 text-xs font-medium tabular-nums text-muted hover:bg-subtle aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-text"
                    >
                      {secs}s
                    </button>
                  ))}
                </div>
              </div>
            </label>
            <FieldProblem problem={timeLimitProblem} id={`${id}-timeLimit`} />
          </div>

          <ImageField
            media={question.media}
            // A new image needs its own description.
            onChange={(media) => change((q) => ({ ...q, media, imageAlt: '' }))}
            alt={question.imageAlt}
            onAltChange={(imageAlt) => change((q) => ({ ...q, imageAlt }))}
            altProblem={problems[`${path}.imageAlt`]}
            onUploading={actions.uploading}
            paste={single}
          />
        </div>

        {!single && (
        <div
          aria-label={t('admin.quizEditor.preview')}
          role="region"
          className={`min-w-0 rounded-lg border border-dashed border-control p-4 ${
            tab === 'preview' ? '' : 'hidden lg:block'
          }`}
        >
          <Preview question={question} />
        </div>
        )}
      </div>
      </Card>
    </section>
  )
})
