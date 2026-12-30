import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from './errorText'

/** The state every small form needs: running, failed, done. */
export function useSubmit(send: () => Promise<unknown>) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await send()
      setDone(true)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setBusy(false)
    }
  }

  return { busy, done, error, submit }
}
