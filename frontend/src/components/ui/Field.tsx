import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { controlClass } from './styles'

interface FieldProps {
  label: string
  /** The label is only read out, not shown. */
  hideLabel?: boolean
  hint?: string
  error?: string
  /** Classes of the wrapper. */
  className?: string
}

/** Label, hint and error of one control, connected for screen readers. */
function Frame({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  children,
}: FieldProps & { id: string; children: (described: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ')
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium text-fg-soft'}>
        {label}
      </label>
      {children({ id, 'aria-describedby': described || undefined, 'aria-invalid': error ? true : undefined })}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Input({ id, label, hideLabel, hint, error, className, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const own = useId()
  return (
    <Frame {...{ label, hideLabel, hint, error, className }} id={id ?? own}>
      {(described) => <input className={controlClass} {...input} {...described} />}
    </Frame>
  )
}

export function Textarea({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  ...textarea
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const own = useId()
  return (
    <Frame {...{ label, hideLabel, hint, error, className }} id={id ?? own}>
      {(described) => <textarea className={`${controlClass} resize-y`} {...textarea} {...described} />}
    </Frame>
  )
}

export function Select({ id, label, hideLabel, hint, error, className, ...select }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const own = useId()
  return (
    <Frame {...{ label, hideLabel, hint, error, className }} id={id ?? own}>
      {(described) => <select className={controlClass} {...select} {...described} />}
    </Frame>
  )
}
