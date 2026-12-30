import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useNavigate, useParams, type BlockerFunction } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { ArrowLeft, Loader2, Plus } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import type { Quiz } from '@lectureflow/shared/quiz'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { useToastStore } from '../../../store/useToastStore'
import { copyQuestion, newQuestion, problemsOf, toDraft, toInput, type Draft, type Problems } from './draft'
import { FieldProblem } from './FieldProblem'
import { QuestionCard, type QuestionActions } from './QuestionCard'
import { input, label } from './styles'

const EMPTY: Draft = { title: '', questions: [] }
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
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm(t('admin.quizEditor.leaveConfirm'))) blocker.proceed()
    else blocker.reset()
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
      requestAnimationFrame(() => document.querySelector('[data-problem]')?.scrollIntoView({ block: 'center' }))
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
      if (isAxiosError(err) && err.response?.data?.error?.code === 'QUIZ_CHANGED') setConflict(true)
      else setSaveError(errorText(t, err))
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <button
      type="button"
      onClick={() => navigate('/admin/quizzes')}
      className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition hover:text-gray-900"
    >
      <ArrowLeft className="h-4 w-4" />
      {t('admin.quizzes.title')}
    </button>
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        <span className="ml-2 text-gray-600">{t('common.loading')}</span>
      </div>
    )
  }

  // Saving an empty form over a quiz that failed to load would erase it.
  if (loadError) {
    return (
      <div className="p-6">
        {back}
        <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {loadError}
        </div>
        <button
          type="button"
          onClick={() => quizId && void load(quizId)}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t('common.retry')}
        </button>
      </div>
    )
  }

  return (
    <div className="p-6">
      {back}
      <h1 className="mb-6 text-2xl font-bold text-gray-900">
        {t(quizId ? 'admin.quizEditor.titleEdit' : 'admin.quizEditor.titleNew')}
      </h1>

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
              className={input}
            />
          </label>
          <FieldProblem problem={problems.title} />
        </div>

        <details className="mb-6 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          <summary className="cursor-pointer font-medium">{t('admin.quizEditor.help.title')}</summary>
          <dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            {[
              ['**bold**  *italic*', 'emphasis'],
              ['`x = 1`', 'inlineCode'],
              ['```java\nint x = 1;\n```', 'codeBlock'],
              ['$a^2 + b^2$', 'inlineFormula'],
              ['$$\n\\sum_{i=1}^{n} i\n$$', 'blockFormula'],
            ].map(([example, key]) => (
              <div key={key} className="contents">
                <dt>
                  <code className="whitespace-pre rounded bg-gray-100 px-1 text-xs">{example}</code>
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
          className="mb-6 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 py-3 text-sm font-medium text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {t('admin.quizEditor.addQuestion')}
        </button>
      </fieldset>

      {conflict && (
        <div role="alert" className="mb-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <p>{t('errors.QUIZ_CHANGED')}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => quizId && void load(quizId)}
              className="rounded-lg border border-amber-400 px-3 py-1.5 font-medium hover:bg-amber-100"
            >
              {t('admin.quizEditor.reload')}
            </button>
            <button
              type="button"
              onClick={() => void save(true)}
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700"
            >
              {t('admin.quizEditor.saveAsCopy')}
            </button>
          </div>
        </div>
      )}
      {saveError && (
        <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {saveError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || uploads > 0 || conflict}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {t(saving ? 'admin.quizEditor.saving' : 'admin.quizEditor.save')}
        </button>
        <button
          type="button"
          onClick={() => navigate('/admin/quizzes')}
          className="rounded-lg border border-gray-300 px-6 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
        >
          {t('common.back')}
        </button>
        {dirty && <span className="text-sm text-gray-500">{t('admin.quizEditor.unsaved')}</span>}
      </div>
    </div>
  )
}
