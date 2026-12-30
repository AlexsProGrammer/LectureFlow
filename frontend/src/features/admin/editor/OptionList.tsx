import { useTranslation } from 'react-i18next'
import { Plus, Trash2 } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { newOption, type DraftQuestion, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { iconButton, input, label } from './styles'

interface OptionListProps {
  question: DraftQuestion
  /** Path of the question, such as `questions.0`. */
  path: string
  problems: Problems
  onChange: (change: (question: DraftQuestion) => DraftQuestion) => void
}

export function OptionList({ question, path, problems, onChange }: OptionListProps) {
  const { t } = useTranslation()
  const { options, correctOptionIds, type } = question
  const single = type === 'single_choice'

  const setText = (id: string, text: string) =>
    onChange((q) => ({ ...q, options: q.options.map((o) => (o.id === id ? { ...o, text } : o)) }))
  const remove = (id: string) =>
    onChange((q) => ({
      ...q,
      options: q.options.filter((o) => o.id !== id),
      correctOptionIds: q.correctOptionIds.filter((c) => c !== id),
    }))
  const mark = (id: string, correct: boolean) =>
    onChange((q) => ({
      ...q,
      correctOptionIds: single ? [id] : correct ? [...q.correctOptionIds, id] : q.correctOptionIds.filter((c) => c !== id),
    }))

  return (
    <fieldset className="mb-3">
      <legend className={label}>
        {t('admin.quizEditor.options')} – {t(single ? 'admin.quizEditor.markOne' : 'admin.quizEditor.markSeveral')}
      </legend>
      {options.map((option, i) => {
        const problem = problems[`${path}.options.${i}.text`]
        const name = `${t('admin.quizEditor.optionLabel')} ${i + 1}`
        return (
          <div key={option.id} className="mb-2">
            <div className="flex items-center gap-2">
              <input
                type={single ? 'radio' : 'checkbox'}
                name={`correct-${question.key}`}
                checked={correctOptionIds.includes(option.id)}
                onChange={(e) => mark(option.id, e.target.checked)}
                aria-label={t('admin.quizEditor.isCorrect', { option: name })}
                className="h-4 w-4 shrink-0 accent-green-600"
              />
              <textarea
                value={option.text}
                onChange={(e) => setText(option.id, e.target.value)}
                rows={Math.min(option.text.split('\n').length, 6)}
                maxLength={LIMITS.quizOption}
                aria-label={name}
                aria-invalid={!!problem}
                placeholder={name}
                className={`${input} resize-y`}
              />
              <button
                type="button"
                onClick={() => remove(option.id)}
                disabled={options.length <= 2}
                aria-label={t('admin.quizEditor.removeOption')}
                title={t('admin.quizEditor.removeOption')}
                className={iconButton}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <FieldProblem problem={problem} />
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => onChange((q) => ({ ...q, options: [...q.options, newOption()] }))}
          disabled={options.length >= LIMITS.quizOptionsMax}
          className="flex items-center gap-1 text-xs text-indigo-600 transition hover:text-indigo-800 disabled:opacity-30"
        >
          <Plus className="h-3 w-3" />
          {t('admin.quizEditor.addOption')}
        </button>
        {single && correctOptionIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange((q) => ({ ...q, correctOptionIds: [] }))}
            className="text-xs text-gray-500 underline hover:text-gray-800"
          >
            {t('admin.quizEditor.clearCorrect')}
          </button>
        )}
      </div>
      <FieldProblem problem={problems[`${path}.options`] ?? problems[`${path}.correctOptionIds`]} />
      {correctOptionIds.length === 0 && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t('admin.quizEditor.survey')}</p>
      )}
    </fieldset>
  )
}
