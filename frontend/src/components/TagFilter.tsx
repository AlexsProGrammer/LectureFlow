import { useTranslation } from 'react-i18next'

/** One button per tag in use; pressing the active one again shows everything. */
export function TagFilter({ tags, active, onChange }: { tags: string[]; active: string | null; onChange: (tag: string | null) => void }) {
  const { t, i18n } = useTranslation()
  const unique = [...new Set(tags)].sort((a, b) => a.localeCompare(b, i18n.language))
  if (!unique.length) return null
  return (
    <div role="group" aria-label={t('admin.quizzes.tags')} className="mb-3 flex flex-wrap gap-1">
      {unique.map((tag) => (
        <button
          key={tag}
          type="button"
          aria-pressed={active === tag}
          onClick={() => onChange(active === tag ? null : tag)}
          className="min-h-11 max-w-full break-words rounded-full bg-subtle px-4 text-sm text-fg-soft aria-pressed:bg-primary aria-pressed:text-white"
        >
          {tag}
        </button>
      ))}
    </div>
  )
}
