import type { KeyboardEvent, ReactNode } from 'react'
import { panelId, tabId } from './styles'

interface TabsProps<T extends string> {
  /** Prefix of the IDs that connect tabs and panels, see `tabPanelProps`. */
  group: string
  label: string
  tabs: { id: T; label: string; badge?: ReactNode }[]
  active: T
  onChange: (id: T) => void
}

export function Tabs<T extends string>({ group, label, tabs, active, onChange }: TabsProps<T>) {
  const onKeyDown = (e: KeyboardEvent) => {
    const at = tabs.findIndex((tab) => tab.id === active)
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = tabs[(to + tabs.length) % tabs.length].id
    onChange(next)
    document.getElementById(tabId(group, next))?.focus()
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex shrink-0 border-b border-line bg-surface px-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={tabId(group, tab.id)}
          aria-selected={tab.id === active}
          aria-controls={panelId(group, tab.id)}
          // One stop for the Tab key; the arrows move within.
          tabIndex={tab.id === active ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className={`flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium ${
            tab.id === active ? 'border-primary-text text-primary-text' : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          {tab.label}
          {tab.badge}
        </button>
      ))}
    </div>
  )
}
