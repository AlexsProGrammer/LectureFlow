import type { ReactNode } from 'react'
import { LanguageSelect } from './LanguageSelect'
import { LegalFooter } from './LegalFooter'
import { SkipLink } from './SkipLink'

/** A card in the middle: start page, login and the other pages without navigation. */
export function CenteredPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-4">
      <SkipLink />
      <header className="flex justify-end py-3">
        <LanguageSelect />
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center pb-8">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-xl sm:p-8">
          {children}
        </div>
      </main>
      <LegalFooter />
    </div>
  )
}
