import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '../lib/useTitle'
import { CenteredPage } from './CenteredPage'

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return (
    <CenteredPage>
      <h1 className="text-center text-2xl font-bold">{title}</h1>
      {children}
    </CenteredPage>
  )
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex min-h-11 items-center justify-center rounded text-sm text-primary-text underline">
      {children}
    </Link>
  )
}
