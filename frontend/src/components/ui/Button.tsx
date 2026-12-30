import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { buttonClass, type Variant } from './styles'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, className, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClass(variant, className)} {...props} />
})

/** A button that only shows an icon, so its name is not optional. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'variant' | 'aria-label'> & { label: string }>(
  function IconButton({ label, title = label, ...props }, ref) {
    return <Button ref={ref} variant="icon" aria-label={label} title={title} {...props} />
  },
)
