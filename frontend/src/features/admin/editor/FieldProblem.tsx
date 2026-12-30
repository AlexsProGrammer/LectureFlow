import { useTranslation } from 'react-i18next'
import type { QuizProblem } from '@lectureflow/shared/quiz'

/** Connect the field to it with `aria-describedby={problem && id}`. */
export function FieldProblem({ problem, id }: { problem?: QuizProblem; id: string }) {
  const { t } = useTranslation()
  if (!problem) return null
  return (
    <p id={id} data-problem className="mt-1 text-sm text-danger">
      {t([`admin.quizEditor.problems.${problem}`, 'errors.VALIDATION_FAILED'])}
    </p>
  )
}
