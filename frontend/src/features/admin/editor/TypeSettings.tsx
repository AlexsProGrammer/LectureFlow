/** The fields only some question types have. */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS } from '@lectureflow/shared/limits'
import type { DraftQuestion, Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { input, label } from './styles'

interface TypeSettingsProps {
  question: DraftQuestion
  path: string
  problems: Problems
  onChange: (change: (question: DraftQuestion) => DraftQuestion) => void
}

export function TypeSettings({ question, path, problems, onChange }: TypeSettingsProps) {
  const { t } = useTranslation()
  const id = useId()
  const { type, numeric, scale } = question

  if (type === 'word_cloud') return <p className="mb-3 text-sm text-muted">{t('admin.quizEditor.cloudHint')}</p>

  if (type === 'numeric') {
    const field = (name: 'value' | 'tolerance', text: string) => {
      const problem = problems[`${path}.numeric.${name}`]
      return (
        <div>
          <label className="block">
            <span className={label}>{t(text)}</span>
            <input
              type="text"
              inputMode="decimal"
              value={numeric[name]}
              onChange={(e) => onChange((q) => ({ ...q, numeric: { ...q.numeric, [name]: e.target.value } }))}
              maxLength={24}
              aria-invalid={!!problem}
              aria-describedby={problem && `${id}-${name}`}
              className={input}
            />
          </label>
          <FieldProblem problem={problem} id={`${id}-${name}`} />
        </div>
      )
    }
    return (
      <fieldset className="mb-3">
        <div className="grid grid-cols-2 gap-3">
          {field('value', 'admin.quizEditor.numericValue')}
          {field('tolerance', 'admin.quizEditor.numericTolerance')}
        </div>
        <p className="mt-1 text-xs text-muted">{t('admin.quizEditor.numericHint')}</p>
      </fieldset>
    )
  }

  if (type === 'scale') {
    const end = (name: 'minLabel' | 'maxLabel', text: string) => (
      <label className="block">
        <span className={label}>{t(text)}</span>
        <input
          type="text"
          value={scale[name]}
          onChange={(e) => onChange((q) => ({ ...q, scale: { ...q.scale, [name]: e.target.value } }))}
          maxLength={LIMITS.scaleLabel}
          className={input}
        />
      </label>
    )
    return (
      <fieldset className="mb-3 space-y-2">
        <label className="block">
          <span className={label}>{t('admin.quizEditor.scaleRange')}</span>
          <select
            value={scale.max}
            onChange={(e) => onChange((q) => ({ ...q, scale: { ...q.scale, max: e.target.value === '10' ? 10 : 5 } }))}
            className={input}
          >
            <option value={5}>{t('admin.quizEditor.scaleOption', { max: 5 })}</option>
            <option value={10}>{t('admin.quizEditor.scaleOption', { max: 10 })}</option>
          </select>
        </label>
        {end('minLabel', 'admin.quizEditor.scaleMinLabel')}
        {end('maxLabel', 'admin.quizEditor.scaleMaxLabel')}
      </fieldset>
    )
  }
  return null
}
