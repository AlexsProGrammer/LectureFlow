/** How a participant answers, one input per kind of answer. */
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS } from '@lectureflow/shared/limits'
import { answerKind, parseNumber, scaleValues } from '@lectureflow/shared/questionTypes'
import { LazyRichText } from '../../../components/LazyRichText'
import { Button } from '../../../components/ui/Button'
import { controlClass } from '../../../components/ui/styles'
import { useRoomStore } from '../../../store/room'
import type { Answer, QuizView } from '../../../store/room/quiz'
import { ownOrder } from './shuffled'

interface InputProps {
  quiz: QuizView
  /** What was sent, once it was. */
  mine: Answer | undefined
  locked: boolean
  submit: (answer: Answer) => void
}

const choice = (selected: boolean, locked: boolean) =>
  `rounded-lg border-2 text-sm font-medium transition ${
    selected ? 'border-primary-text bg-primary-soft text-primary-text' : 'border-line'
  } ${locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary-text'}`

function Options({ quiz, mine, locked, submit }: InputProps) {
  const { t } = useTranslation()
  const question = quiz.question!
  const [chosen, setChosen] = useState<string[]>([])
  const several = question.type === 'multiple_choice'
  const selected = quiz.hasAnswered ? (mine?.optionIds ?? []) : chosen

  return (
    <fieldset className="mt-6 space-y-3">
      <legend className={several ? 'mb-2 text-sm text-muted' : 'sr-only'}>
        {t(several ? 'room.quiz.several' : 'room.quiz.options')}
      </legend>
      {ownOrder(quiz).map((option) => (
        <label key={option.id} className={`flex min-h-11 items-center gap-3 px-4 py-3 ${choice(selected.includes(option.id), locked)}`}>
          <input
            type={several ? 'checkbox' : 'radio'}
            name={question.id}
            checked={selected.includes(option.id)}
            disabled={locked}
            onChange={(e) =>
              setChosen(
                !several ? [option.id] : e.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id),
              )
            }
            className="h-5 w-5 shrink-0 accent-indigo-600"
          />
          <span className="min-w-0">
            <LazyRichText text={option.text} inline />
          </span>
        </label>
      ))}
      {!quiz.hasAnswered && (
        <Button variant="primary" onClick={() => submit({ optionIds: chosen })} disabled={locked || !chosen.length}>
          {t(several ? 'room.quiz.submitAnswer' : 'room.quiz.confirm')}
        </Button>
      )}
    </fieldset>
  )
}

function Scale({ quiz, mine, locked, submit }: InputProps) {
  const { t } = useTranslation()
  const question = quiz.question!
  const scale = question.scale!
  const [chosen, setChosen] = useState('')
  const selected = quiz.hasAnswered ? mine?.optionIds?.[0] : chosen

  return (
    <fieldset className="mt-6">
      <legend className="sr-only">{t('room.quiz.options')}</legend>
      <div className="grid grid-cols-5 gap-2">
        {scaleValues(scale.max).map((value) => (
          <label key={value} className={`relative flex min-h-11 items-center justify-center ${choice(selected === value, locked)} focus-within:outline focus-within:outline-2 focus-within:outline-primary-text`}>
            <input
              type="radio"
              name={question.id}
              value={value}
              checked={selected === value}
              disabled={locked}
              onChange={() => setChosen(value)}
              className="sr-only"
            />
            {value}
          </label>
        ))}
      </div>
      {(scale.minLabel || scale.maxLabel) && (
        <div className="mt-1 flex justify-between gap-4 text-xs text-muted">
          <span className="min-w-0 break-words">{scale.minLabel && `1 – ${scale.minLabel}`}</span>
          <span className="min-w-0 break-words text-right">{scale.maxLabel && `${scale.max} – ${scale.maxLabel}`}</span>
        </div>
      )}
      {!quiz.hasAnswered && (
        <Button variant="primary" className="mt-4" onClick={() => submit({ optionIds: [chosen] })} disabled={locked || !chosen}>
          {t('room.quiz.confirm')}
        </Button>
      )}
    </fieldset>
  )
}

function Numeric({ quiz, mine, locked, submit }: InputProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const value = parseNumber(draft)
  const invalid = !!draft.trim() && value === null

  const send = (e: FormEvent) => {
    e.preventDefault()
    if (value !== null && !locked) submit({ number: value })
  }
  return (
    <form onSubmit={send} className="mt-6">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={t('room.quiz.yourAnswer')}
        placeholder={t('room.quiz.numberPlaceholder')}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'number-problem' : undefined}
        value={quiz.hasAnswered ? String(mine?.number ?? '') : draft}
        onChange={(e) => setDraft(e.target.value)}
        disabled={locked}
        maxLength={24}
        className={controlClass}
      />
      {invalid && (
        <p id="number-problem" className="mt-1 text-sm text-danger">
          {t('room.quiz.numberInvalid')}
        </p>
      )}
      {!quiz.hasAnswered && (
        <Button type="submit" variant="primary" className="mt-4" disabled={locked || value === null}>
          {t('room.quiz.submitAnswer')}
        </Button>
      )}
    </form>
  )
}

function Words({ quiz, mine, locked, submit }: InputProps) {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState<string[]>(Array(LIMITS.cloudWords).fill(''))
  const shown = quiz.hasAnswered ? (mine?.words ?? []) : drafts
  const words = drafts.map((word) => word.trim()).filter(Boolean)

  const send = (e: FormEvent) => {
    e.preventDefault()
    if (words.length && !locked) submit({ words })
  }
  return (
    <form onSubmit={send} className="mt-6 space-y-2">
      <p className="text-sm text-muted">{t('room.quiz.wordsHint', { count: LIMITS.cloudWords })}</p>
      {drafts.map((_, i) => (
        <input
          key={i}
          type="text"
          aria-label={t('room.quiz.word', { number: i + 1 })}
          placeholder={t('room.quiz.word', { number: i + 1 })}
          value={shown[i] ?? ''}
          onChange={(e) => setDrafts(drafts.map((word, at) => (at === i ? e.target.value : word)))}
          disabled={locked}
          maxLength={LIMITS.cloudWord}
          className={controlClass}
        />
      ))}
      {!quiz.hasAnswered && (
        <Button type="submit" variant="primary" disabled={locked || !words.length}>
          {t('room.quiz.submitAnswer')}
        </Button>
      )}
    </form>
  )
}

function Text({ quiz, mine, locked, submit }: InputProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  return (
    <div className="mt-6">
      <textarea
        value={quiz.hasAnswered ? (mine?.text ?? '') : draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t('room.quiz.openTextPlaceholder')}
        aria-label={t('room.quiz.yourAnswer')}
        disabled={locked}
        maxLength={LIMITS.openAnswer}
        className={controlClass}
        rows={4}
      />
      {!quiz.hasAnswered && (
        <Button variant="primary" className="mt-4" onClick={() => submit({ text: draft.trim() })} disabled={locked || !draft.trim()}>
          {t('room.quiz.submitAnswer')}
        </Button>
      )}
    </div>
  )
}

/** The phase `question`: choose, then confirm, so that a slip of the finger does not count. */
export function Answering({ quiz, closed }: { quiz: QuizView; closed: boolean }) {
  const submitAnswer = useRoomStore((state) => state.submitAnswer)
  const question = quiz.question!
  const [sending, setSending] = useState(false)

  const submit = async (answer: Answer) => {
    setSending(true)
    await submitAnswer(question.id, answer)
    setSending(false)
  }
  const props: InputProps = {
    quiz,
    mine: quiz.myAnswers[question.id],
    locked: quiz.hasAnswered || closed || sending,
    submit: (answer) => void submit(answer),
  }

  if (question.type === 'scale') return <Scale {...props} />
  const Input = { options: Options, number: Numeric, words: Words, text: Text }[answerKind(question.type)]
  return <Input {...props} />
}
