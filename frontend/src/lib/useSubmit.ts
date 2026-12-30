import { useState, type FormEvent } from 'react'
import { useFormError } from './useFormError'

/** The state every small form needs: running, failed, done. */
export function useSubmit(send: () => Promise<unknown>, fallback: string, fields?: Record<string, string>) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const problem = useFormError()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    problem.clear()
    setBusy(true)
    try {
      await send()
      setDone(true)
    } catch (err) {
      problem.failWith(err, fallback, fields)
    } finally {
      setBusy(false)
    }
  }

  return { busy, done, errorOf: problem.errorOf, submit }
}
