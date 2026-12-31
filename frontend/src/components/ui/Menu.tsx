import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { IconButton } from './Button'

const CloseMenu = createContext<() => void>(() => {})

/** A button that opens a list of actions. Closed by Escape and by leaving it. */
export function Menu({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  /** Back to the button, so that the focus is not lost with the list. */
  const close = () => {
    trigger.current?.focus()
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    // Safari does not focus clicked buttons, so blur alone would not tell.
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) close()
      }}
    >
      <IconButton ref={trigger} label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon}
      </IconButton>
      {open && (
        <div className="absolute right-0 z-30 w-60 rounded-lg border border-line bg-surface py-1 shadow-lg">
          <CloseMenu.Provider value={close}>{children}</CloseMenu.Provider>
        </div>
      )}
    </div>
  )
}

export function MenuItem({ children, danger, onSelect }: { children: ReactNode; danger?: boolean; onSelect: () => unknown }) {
  const close = useContext(CloseMenu)
  return (
    <button
      type="button"
      onClick={() => {
        close()
        void onSelect()
      }}
      className={`flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm hover:bg-subtle ${danger ? 'text-danger' : 'text-fg-soft'}`}
    >
      {children}
    </button>
  )
}
