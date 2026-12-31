import { useEffect } from 'react'
import { useConfigStore } from '../store/useConfigStore'

/** The browser title of a page, such as "K7MPQ2 – LectureFlow". */
export function useTitle(page?: string) {
  const instance = useConfigStore((state) => state.instanceName)
  useEffect(() => {
    document.title = page ? `${page} – ${instance}` : instance
  }, [page, instance])
}
