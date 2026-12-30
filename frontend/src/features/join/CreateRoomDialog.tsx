import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { LIMITS } from '@lectureflow/shared/limits'
import type { QuizSummary } from '@lectureflow/shared/quiz'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input, Select } from '../../components/ui/Field'
import api from '../../lib/api'
import { errorText } from '../../lib/errorText'
import { saveReadyQuiz } from '../../lib/readyQuiz'
import { saveHostKey } from '../../lib/storage'
import { useAuthStore } from '../../store/useAuthStore'

/** A name, optionally a quiz, and straight on to the room with its QR code. */
export function CreateRoomDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [name, setName] = useState('')
  const [quizId, setQuizId] = useState('')
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    // Only a convenience: without the list the room is created all the same.
    api.get<QuizSummary[]>('/quizzes').then(
      ({ data }) => setQuizzes(data),
      () => {},
    )
  }, [user])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setCreating(true)
    try {
      const { data } = await api.post<{ code: string; hostKey?: string }>('/rooms', { name: name.trim() })
      if (data.hostKey) saveHostKey(data.code, data.hostKey)
      const quiz = quizzes.find((q) => q.id === quizId)
      if (quiz) saveReadyQuiz(data.code, { id: quiz.id, title: quiz.title })
      navigate(`/room/${data.code}`, { state: { created: true } })
    } catch (err) {
      setError(errorText(t, err))
      setCreating(false)
    }
  }

  return (
    <Dialog title={t('create.title')} onClose={onClose}>
      <form onSubmit={create} className="space-y-4">
        <Input
          data-autofocus
          label={t('admin.dashboard.roomName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.roomName}
          error={error ?? undefined}
        />
        {quizzes.length > 0 && (
          <Select label={t('create.quiz')} value={quizId} onChange={(e) => setQuizId(e.target.value)}>
            <option value="">{t('create.noQuiz')}</option>
            {quizzes.map((quiz) => (
              <option key={quiz.id} value={quiz.id}>
                {quiz.title}
              </option>
            ))}
          </Select>
        )}
        {!user && (
          <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
            {t('guest.warning')} {t('guest.needsAccount')}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={creating}>
            {creating ? t('common.loading') : t('create.submit')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
