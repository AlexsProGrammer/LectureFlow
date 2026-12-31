import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorCode, errorText } from './errorText'

/**
 * Why a form could not be sent, at the field it is about, which gets the focus.
 * Fields are named by their ID.
 */
export function useFormError() {
  const { t } = useTranslation()
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null)

  useEffect(() => {
    if (problem) document.getElementById(problem.field)?.focus()
  }, [problem])

  return {
    clear: () => setProblem(null),
    fail: (field: string, text: string) => setProblem({ field, text }),
    /** `fields` names the field of an error code, `fallback` takes all others. */
    failWith: (err: unknown, fallback: string, fields: Record<string, string> = {}) =>
      setProblem({ field: fields[errorCode(err) ?? ''] ?? fallback, text: errorText(t, err) }),
    errorOf: (field: string) => (problem?.field === field ? problem.text : undefined),
  }
}
