/** A question made up in the lecture, with a photo or screenshot if wanted. No quiz is saved. */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS } from '@lectureflow/shared/limits'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { useRoomStore } from '../../../store/room'
import { newQuestion, problemsOf, toInput, type Draft, type Problems } from '../../admin/editor/draft'
import { QuestionCard, type QuestionActions } from '../../admin/editor/QuestionCard'

const NO_PROBLEMS: Problems = {}

export function AdhocDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const startAdhoc = useRoomStore((state) => state.startAdhoc)
  // Filled in already: with a screenshot there is often nothing left to write.
  const [question, setQuestion] = useState(() => ({ ...newQuestion(), content: t('room.quiz.adhoc.content') }))
  const [uploads, setUploads] = useState(0)
  const [showProblems, setShowProblems] = useState(false)
  const [sending, setSending] = useState(false)

  const draft: Draft = { title: t('room.quiz.adhoc.title').slice(0, LIMITS.quizTitle), tags: '', questions: [question] }
  const problems = showProblems ? problemsOf(draft) : NO_PROBLEMS

  const actions = useMemo<QuestionActions>(
    () => ({
      change: (_, change) => setQuestion(change),
      uploading: (running) => setUploads((count) => count + (running ? 1 : -1)),
      move: () => {},
      duplicate: () => {},
      remove: () => {},
    }),
    [],
  )

  const ask = async () => {
    if (Object.keys(problemsOf(draft)).length) return setShowProblems(true)
    setSending(true)
    const { title, questions } = toInput(draft)
    if (await startAdhoc({ title, question: questions[0] })) onClose()
    else setSending(false)
  }

  return (
    <Dialog title={t('room.quiz.adhoc.button')} onClose={onClose}>
      <QuestionCard single question={question} index={0} total={1} problems={problems} actions={actions} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" onClick={() => void ask()} disabled={sending || uploads > 0}>
          {t('room.quiz.adhoc.ask')}
        </Button>
      </div>
    </Dialog>
  )
}
