import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, CheckCircle, Copy, Trash2 } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { QUESTION_TYPES, type QuestionType } from '@lectureflow/shared/quiz'
import { LazyRichText } from '../../../components/LazyRichText'
import { newOption, type DraftQuestion, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { ImageField } from './ImageField'
import { OptionList } from './OptionList'
import { iconButton, input, label } from './styles'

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
}

function Preview({ question }: { question: DraftQuestion }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 text-sm text-gray-900">
      {question.content.trim() ? (
        <div className="text-base font-medium">
          <LazyRichText text={question.content} />
        </div>
      ) : (
        <p className="text-gray-400">{t('admin.quizEditor.previewEmpty')}</p>
      )}
      {question.media && (
        <img
          src={question.media.url}
          width={question.media.width}
          height={question.media.height}
          alt={t('admin.quizEditor.image')}
          className="h-auto max-h-48 w-auto max-w-full rounded-lg border border-gray-200"
        />
      )}
      {question.options.map((option) => {
        const correct = question.correctOptionIds.includes(option.id)
        return (
          <div
            key={option.id}
            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
              correct ? 'border-green-400 bg-green-50' : 'border-gray-200'
            }`}
          >
            <LazyRichText text={option.text} inline />
            {correct && (
              <CheckCircle aria-label={t('room.quiz.result.correct')} className="h-4 w-4 shrink-0 text-green-600" />
            )}
          </div>
        )
      })}
      {question.explanation.trim() && (
        <div className="rounded-lg bg-blue-50 px-3 py-2">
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
}: QuestionCardProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const path = `questions.${index}`
  const change = (update: (q: DraftQuestion) => DraftQuestion) => actions.change(question.key, update)

  const changeType = (type: QuestionType) => {
    const hasText = question.options.some((option) => option.text.trim())
    if (type === 'open_text' && hasText && !window.confirm(t('admin.quizEditor.typeChangeConfirm'))) return
    change((q) => {
      if (type === 'open_text') return { ...q, type, options: [], correctOptionIds: [] }
      return {
        ...q,
        type,
        options: q.options.length ? q.options : [newOption(), newOption()],
        correctOptionIds: type === 'single_choice' ? q.correctOptionIds.slice(0, 1) : q.correctOptionIds,
      }
    })
  }

  const heading = `${t('admin.quizEditor.questionContent')} ${index + 1}`
  const action = (name: string, icon: React.ReactNode, run: () => void, disabled = false) => (
    <button
      type="button"
      onClick={run}
      disabled={disabled}
      aria-label={t(name)}
      title={t(name)}
      className={iconButton}
    >
      {icon}
    </button>
  )

  return (
    <section aria-label={heading} className="mb-6 rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700">{heading}</h2>
        <div className="flex gap-1">
          {action('admin.quizEditor.moveUp', <ArrowUp className="h-4 w-4" />, () => actions.move(question.key, -1), index === 0)}
          {action('admin.quizEditor.moveDown', <ArrowDown className="h-4 w-4" />, () => actions.move(question.key, 1), index === total - 1)}
          {action('admin.quizEditor.duplicateQuestion', <Copy className="h-4 w-4" />, () => actions.duplicate(question.key), total >= LIMITS.quizQuestions)}
          {action('admin.quizEditor.removeQuestion', <Trash2 className="h-4 w-4 text-red-500" />, () => actions.remove(question.key))}
        </div>
      </div>

      {/* Phones switch between the two, large screens show both. */}
      <div className="mb-3 flex gap-2 lg:hidden">
        {(['edit', 'preview'] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className="rounded-lg px-3 py-1 text-sm font-medium text-gray-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
          >
            {t(`admin.quizEditor.${name}`)}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className={tab === 'edit' ? 'min-w-0' : 'hidden min-w-0 lg:block'}>
          <label className="mb-3 block">
            <span className={label}>{t('admin.quizEditor.questionType')}</span>
            <select value={question.type} onChange={(e) => changeType(e.target.value as QuestionType)} className={input}>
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
                aria-invalid={!!problems[`${path}.content`]}
                rows={4}
                className={input}
              />
            </label>
            <FieldProblem problem={problems[`${path}.content`]} />
          </div>

          {question.type !== 'open_text' && (
            <OptionList question={question} path={path} problems={problems} onChange={change} />
          )}

          <div className="mb-3">
            <label className="block">
              <span className={label}>{t('admin.quizEditor.explanation')}</span>
              <textarea
                value={question.explanation}
                onChange={(e) => change((q) => ({ ...q, explanation: e.target.value }))}
                maxLength={LIMITS.explanation}
                rows={2}
                className={input}
              />
            </label>
            <FieldProblem problem={problems[`${path}.explanation`]} />
          </div>

          <ImageField
            media={question.media}
            onChange={(media) => change((q) => ({ ...q, media }))}
            onUploading={actions.uploading}
          />
        </div>

        <div
          aria-label={t('admin.quizEditor.preview')}
          role="region"
          className={`min-w-0 rounded-lg border border-dashed border-gray-300 p-4 ${
            tab === 'preview' ? '' : 'hidden lg:block'
          }`}
        >
          <Preview question={question} />
        </div>
      </div>
    </section>
  )
})
