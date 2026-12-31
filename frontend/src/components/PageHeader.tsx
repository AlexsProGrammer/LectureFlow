import type { ReactNode } from 'react'
import { useTitle } from '../lib/useTitle'

/** Heading of an admin page. The actions wrap below it on small screens. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  useTitle(title)
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="min-w-0 break-words text-2xl font-bold">{title}</h1>
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
