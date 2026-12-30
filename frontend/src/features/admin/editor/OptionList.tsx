import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2 } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { Button, IconButton } from '../../../components/ui/Button'
import { newOption, type DraftQuestion, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { input, label } from './styles'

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
  const single = type !== 'multiple_choice'
  /** True/false always has exactly its two options. */
  const fixed = type === 'true_false'
  const id = useId()
  /** About the list as a whole. The first option carries it. */
  const listProblem = problems[`${path}.options`] ?? problems[`${path}.correctOptionIds`]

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
        {t(single ? 'admin.quizEditor.markOne' : 'admin.quizEditor.markSeveral')}
      </legend>
      {options.map((option, i) => {
        const problem = problems[`${path}.options.${i}.text`]
        const name = `${t('admin.quizEditor.optionLabel')} ${i + 1}`
        const about = [problem && `${id}-${i}`, i === 0 && listProblem && `${id}-list`].filter(Boolean).join(' ')
        return (
          <div key={option.id} className="mb-2">
            <div className="flex items-center gap-1">
              <label className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
                <input
                  type={single ? 'radio' : 'checkbox'}
                  name={`correct-${question.key}`}
                  checked={correctOptionIds.includes(option.id)}
                  onChange={(e) => mark(option.id, e.target.checked)}
                  aria-label={t('admin.quizEditor.isCorrect', { option: name })}
                  className="h-5 w-5 accent-green-600"
                />
              </label>
              <textarea
                value={option.text}
                onChange={(e) => setText(option.id, e.target.value)}
                rows={Math.min(option.text.split('\n').length, 6)}
                maxLength={LIMITS.quizOption}
                aria-label={name}
                aria-invalid={!!about}
                aria-describedby={about || undefined}
                placeholder={name}
                className={`${input} resize-y`}
              />
              <IconButton label={t('admin.quizEditor.removeOption')} onClick={() => remove(option.id)} disabled={fixed || options.length <= 2}>
                <Trash2 aria-hidden className="h-4 w-4" />
              </IconButton>
            </div>
            <FieldProblem problem={problem} id={`${id}-${i}`} />
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-4">
        {!fixed && (
          <Button variant="link" onClick={() => onChange((q) => ({ ...q, options: [...q.options, newOption()] }))} disabled={options.length >= LIMITS.quizOptionsMax}>
            <Plus aria-hidden className="h-4 w-4" />
            {t('admin.quizEditor.addOption')}
          </Button>
        )}
        {single && correctOptionIds.length > 0 && (
          <Button variant="link" onClick={() => onChange((q) => ({ ...q, correctOptionIds: [] }))}>
            {t('admin.quizEditor.clearCorrect')}
          </Button>
        )}
      </div>
      <FieldProblem problem={listProblem} id={`${id}-list`} />
      {correctOptionIds.length === 0 && (
        <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{t('admin.quizEditor.survey')}</p>
      )}
    </fieldset>
  )
}
