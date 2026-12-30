/** Class names for elements that cannot be one of the components, such as links. */

export type Variant = 'primary' | 'secondary' | 'danger' | 'dangerSolid' | 'icon' | 'link'

const variants: Record<Variant, string> = {
  primary: 'rounded-lg bg-primary px-4 text-white hover:bg-primary-hover',
  secondary: 'rounded-lg border border-line bg-surface px-4 text-fg-soft hover:bg-subtle',
  danger: 'rounded-lg border border-danger/40 bg-surface px-4 text-danger hover:bg-danger-soft',
  dangerSolid: 'rounded-lg bg-danger-solid px-4 text-white hover:opacity-90',
  icon: 'min-w-11 shrink-0 rounded-lg px-2 text-muted hover:bg-subtle hover:text-fg',
  link: 'rounded text-primary-text underline',
}

/** 44 px high, so that a finger hits it. */
export const buttonClass = (variant: Variant = 'secondary', extra = '') =>
  `inline-flex min-h-11 items-center justify-center gap-2 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${extra}`

/** At least 16 px text: iOS zooms into anything smaller. */
export const controlClass =
  'min-h-11 w-full min-w-0 rounded-lg border border-control bg-surface px-3 py-2 text-base text-fg placeholder:text-muted disabled:bg-subtle aria-[invalid=true]:border-danger aria-[invalid=true]:border-2'

export const tabId = (group: string, id: string) => `${group}-tab-${id}`
export const panelId = (group: string, id: string) => `${group}-panel-${id}`
export const tabPanelProps = (group: string, id: string) => ({
  id: panelId(group, id),
  role: 'tabpanel',
  'aria-labelledby': tabId(group, id),
})
