import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useNavigate, useParams, type BlockerFunction } from 'react-router-dom'
import { ArrowLeft, Loader2, Plus } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import type { Quiz } from '@lectureflow/shared/quiz'
import { PageHeader } from '../../../components/PageHeader'
import { Button } from '../../../components/ui/Button'
import { ErrorState, Spinner } from '../../../components/ui/States'
import api from '../../../lib/api'
import { errorCode, errorText } from '../../../lib/errorText'
import { confirm } from '../../../store/useConfirmStore'
import { useToastStore } from '../../../store/useToastStore'
import { copyQuestion, newQuestion, problemsOf, toDraft, toInput, type Draft, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { QuestionCard, type QuestionActions } from './QuestionCard'
import { input, label } from './styles'

const EMPTY: Draft = { title: '', tags: '', questions: [] }
const NO_PROBLEMS: Problems = {}
/** What counts as a change. */
const fingerprint = (draft: Draft) => JSON.stringify(toInput(draft))

export function QuizEditorPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { quizId } = useParams<{ quizId: string }>()
  const showNotice = useToastStore((state) => state.showNotice)

  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [saved, setSaved] = useState(() => fingerprint(EMPTY))
  const [updatedAt, setUpdatedAt] = useState('')
  const [loading, setLoading] = useState(!!quizId)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [showProblems, setShowProblems] = useState(false)
  const [uploads, setUploads] = useState(0)

  /** The quiz the draft belongs to. */
  const loadedId = useRef<string>()
  const dirtyRef = useRef(false)
  const dirty = useMemo(() => fingerprint(draft) !== saved, [draft, saved])
  const problems = useMemo(() => (showProblems ? problemsOf(draft) : NO_PROBLEMS), [draft, showProblems])

  /** Takes over what the server has stored. */
  const adopt = useCallback((quiz: Quiz, keys?: string[]) => {
    const next = toDraft(quiz, keys)
    loadedId.current = quiz.id
    dirtyRef.current = false
    setDraft(next)
    setSaved(fingerprint(next))
    setUpdatedAt(quiz.updatedAt)
    setConflict(false)
    setShowProblems(false)
    setSaveError(null)
  }, [])

  const load = useCallback(
    async (id: string) => {
      setLoading(true)
      setLoadError(null)
      try {
        adopt((await api.get<Quiz>(`/quizzes/${id}`)).data)
      } catch (err) {
        setLoadError(errorText(t, err))
      } finally {
        setLoading(false)
      }
    },
    [adopt, t],
  )

  useEffect(() => {
    // Right after creating or copying, the draft already is this quiz.
    if (quizId && quizId !== loadedId.current) void load(quizId)
  }, [quizId, load])

  useEffect(() => {
    dirtyRef.current = dirty
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
      [],
    ),
  )
  const asking = useRef(false)
  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return
    asking.current = true
    const question = { message: t('admin.quizEditor.leaveConfirm'), confirmLabel: t('admin.quizEditor.leave'), danger: true }
    void confirm(question).then((leave) => {
      asking.current = false
      if (leave) blocker.proceed()
      else blocker.reset()
    })
  }, [blocker, t])

  const actions = useMemo<QuestionActions>(() => {
    const edit = (change: (questions: Draft['questions']) => Draft['questions']) =>
      setDraft((current) => ({ ...current, questions: change(current.questions) }))
    return {
      change: (key, change) => edit((list) => list.map((q) => (q.key === key ? change(q) : q))),
      move: (key, by) =>
        edit((list) => {
          const from = list.findIndex((q) => q.key === key)
          const next = [...list]
          const [question] = next.splice(from, 1)
          next.splice(from + by, 0, question)
          return next
        }),
      duplicate: (key) =>
        edit((list) => list.flatMap((q) => (q.key === key ? [q, copyQuestion(q)] : [q]))),
      remove: (key) => edit((list) => list.filter((q) => q.key !== key)),
      uploading: (running) => setUploads((count) => count + (running ? 1 : -1)),
    }
  }, [])

  /** Saves over the loaded quiz, or as a new one. */
  const save = async (asCopy = false) => {
    setSaveError(null)
    // The same ending the server gives a copy.
    const suffix = asCopy ? ' (Copy)' : ''
    const content = { ...draft, title: draft.title.slice(0, LIMITS.quizTitle - suffix.length) + suffix }
    if (Object.keys(problemsOf(content)).length) {
      setShowProblems(true)
      setSaveError(t('admin.quizEditor.fixProblems'))
      // After the messages are on the page.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }

    setSaving(true)
    const id = asCopy ? undefined : quizId
    try {
      const res = id
        ? await api.put<Quiz>(`/quizzes/${id}`, { ...toInput(content), updatedAt })
        : await api.post<Quiz>('/quizzes', toInput(content))
      adopt(res.data, draft.questions.map((q) => q.key))
      showNotice('admin.quizEditor.saveSuccess')
      if (res.data.id !== quizId) navigate(`/admin/quizzes/${res.data.id}/edit`, { replace: true })
    } catch (err) {
      if (errorCode(err) === 'QUIZ_CHANGED') setConflict(true)
      else setSaveError(errorText(t, err))
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <Button variant="link" className="mb-4" onClick={() => navigate('/admin/quizzes')}>
      <ArrowLeft aria-hidden className="h-4 w-4" />
      {t('admin.quizzes.title')}
    </Button>
  )

  if (loading) return <Spinner />

  const tagProblem = Object.entries(problems).find(([path]) => path === 'tags' || path.startsWith('tags.'))?.[1]

  // Saving an empty form over a quiz that failed to load would erase it.
  if (loadError) {
    return (
      <div className="p-4 sm:p-6">
        {back}
        <ErrorState message={loadError} onRetry={() => quizId && void load(quizId)} />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6">
      {back}
      <PageHeader title={t(quizId ? 'admin.quizEditor.titleEdit' : 'admin.quizEditor.titleNew')} />

      {/* Nothing may change while the request is on its way. */}
      <fieldset disabled={saving} className="min-w-0">
        <div className="mb-4">
          <label className="block">
            <span className={label}>{t('admin.quizEditor.quizTitle')}</span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft((current) => ({ ...current, title: e.target.value }))}
              maxLength={LIMITS.quizTitle}
              aria-invalid={!!problems.title}
              aria-describedby={problems.title && 'quiz-title-problem'}
              className={input}
            />
          </label>
          <FieldProblem problem={problems.title} id="quiz-title-problem" />
        </div>

        <div className="mb-4">
          <label className="block">
            <span className={label}>{t('admin.quizEditor.tags')}</span>
            <input
              type="text"
              value={draft.tags}
              onChange={(e) => setDraft((current) => ({ ...current, tags: e.target.value }))}
              aria-invalid={!!tagProblem}
              aria-describedby={tagProblem && 'quiz-tags-problem'}
              className={input}
            />
          </label>
          <FieldProblem problem={tagProblem} id="quiz-tags-problem" />
        </div>

        <details className="mb-6 rounded-lg border border-line bg-surface px-4 text-sm text-fg-soft">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">{t('admin.quizEditor.help.title')}</summary>
          <dl className="grid gap-x-4 gap-y-2 pb-3 sm:grid-cols-[auto_1fr]">
            {[
              ['**bold**  *italic*', 'emphasis'],
              ['`x = 1`', 'inlineCode'],
              ['```java\nint x = 1;\n```', 'codeBlock'],
              ['$a^2 + b^2$', 'inlineFormula'],
              ['$$\n\\sum_{i=1}^{n} i\n$$', 'blockFormula'],
            ].map(([example, key]) => (
              <div key={key} className="contents">
                <dt className="min-w-0">
                  <code className="whitespace-pre-wrap rounded bg-subtle px-1 text-xs">{example}</code>
                </dt>
                <dd>{t(`admin.quizEditor.help.${key}`)}</dd>
              </div>
            ))}
          </dl>
        </details>

        {draft.questions.map((question, i) => (
          <QuestionCard
            key={question.key}
            question={question}
            index={i}
            total={draft.questions.length}
            problems={problems}
            actions={actions}
          />
        ))}

        <button
          type="button"
          onClick={() => setDraft((current) => ({ ...current, questions: [...current.questions, newQuestion()] }))}
          disabled={draft.questions.length >= LIMITS.quizQuestions}
          className="mb-6 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-control py-3 text-sm font-medium text-muted transition hover:border-primary-text hover:text-primary-text disabled:opacity-50"
        >
          <Plus aria-hidden className="h-4 w-4" />
          {t('admin.quizEditor.addQuestion')}
        </button>
      </fieldset>

      {conflict && (
        <div role="alert" className="mb-4 rounded-lg bg-warning-soft p-4 text-sm text-warning">
          <p>{t('errors.QUIZ_CHANGED')}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button onClick={() => quizId && void load(quizId)}>{t('admin.quizEditor.reload')}</Button>
            <Button variant="primary" onClick={() => void save(true)}>
              {t('admin.quizEditor.saveAsCopy')}
            </Button>
          </div>
        </div>
      )}
      {saveError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {saveError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={() => void save()} disabled={saving || uploads > 0 || conflict}>
          {saving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
          {t(saving ? 'admin.quizEditor.saving' : 'admin.quizEditor.save')}
        </Button>
        <Button onClick={() => navigate('/admin/quizzes')}>{t('common.back')}</Button>
        {dirty && <span className="text-sm text-muted">{t('admin.quizEditor.unsaved')}</span>}
      </div>
    </div>
  )
}
