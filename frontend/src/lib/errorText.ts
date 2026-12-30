import { isAxiosError } from 'axios'
import type { TFunction } from 'i18next'

interface ErrorBody {
  error?: { code?: string; details?: unknown }
}

/** The translated text for an error code of the API. */
export function errorText(t: TFunction, err: unknown): string {
  if (!isAxiosError<ErrorBody>(err) || !err.response) return t('errors.UNREACHABLE')
  const { code, details } = err.response.data?.error ?? {}
  // A failed validation names the broken rule in its first detail.
  const rule = code === 'VALIDATION_FAILED' && Array.isArray(details) ? details[0]?.message : undefined
  return t([`errors.${rule}`, `errors.${code}`, 'errors.UNKNOWN'])
}
