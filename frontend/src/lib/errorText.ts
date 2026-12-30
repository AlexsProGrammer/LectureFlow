import type { TFunction } from 'i18next'
import { isApiError } from './api'

interface ErrorBody {
  error?: { code?: string; details?: unknown }
}

/** The code the API gave for a failed request. A failed validation names the broken rule. */
export function errorCode(err: unknown): string | undefined {
  if (!isApiError(err) || !err.response) return undefined
  const { code, details } = (err.response.data as ErrorBody | undefined)?.error ?? {}
  const rule = code === 'VALIDATION_FAILED' && Array.isArray(details) ? details[0]?.message : undefined
  return typeof rule === 'string' && /^[A-Z_]+$/.test(rule) ? rule : code
}

/** The translated text for an error code of the API. */
export function errorText(t: TFunction, err: unknown): string {
  if (!isApiError(err) || !err.response) return t('errors.UNREACHABLE')
  return t([`errors.${errorCode(err)}`, 'errors.UNKNOWN'])
}
