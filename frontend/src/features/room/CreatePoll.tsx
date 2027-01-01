import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Send, X } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { Button, IconButton } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input, Select } from '../../components/ui/Field'
import { useRoomStore } from '../../store/room'
import type { ShowResults } from './types'

/** The host's button for a new poll, with its dialog. */
export function CreatePoll({ onCreated }: { onCreated?: () => void }) {
  const { t } = useTranslation()
  const createPoll = useRoomStore((state) => state.createPoll)
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [showResults, setShowResults] = useState<ShowResults>('afterVote')

  const filled = options.map((o) => o.trim()).filter((o) => o.length > 0)
  const duplicate = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length

  const updateOption = (index: number, value: string) => setOptions(options.map((o, i) => (i === index ? value : o)))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedQuestion = question.trim()
    if (!trimmedQuestion || filled.length < 2 || duplicate) return

    // A failed attempt keeps the dialog and what was typed.
    if (!(await createPoll(trimmedQuestion, filled, showResults))) return
    setQuestion('')
    setOptions(['', ''])
    setShowResults('afterVote')
    setOpen(false)
    onCreated?.()
  }

  return (
    <>
      <Button variant="primary" title={t('room.poll.create')} onClick={() => setOpen(true)}>
        <Plus aria-hidden size={16} />
        <span className="sr-only sm:not-sr-only">{t('room.poll.create')}</span>
      </Button>

      {open && (
        <Dialog title={t('room.poll.create')} onClose={() => setOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={t('room.poll.question')}
              data-autofocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={LIMITS.pollQuestion}
              placeholder={t('room.poll.questionPlaceholder')}
            />

            <div className="space-y-2">
              {options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    label={t('room.poll.optionPlaceholder', { number: index + 1 })}
                    hideLabel
                    className="flex-1"
                    value={option}
                    onChange={(e) => updateOption(index, e.target.value)}
                    maxLength={LIMITS.pollOption}
                    placeholder={t('room.poll.optionPlaceholder', { number: index + 1 })}
                  />
                  {options.length > 2 && (
                    <IconButton label={t('room.poll.removeOption')} onClick={() => setOptions(options.filter((_, i) => i !== index))}>
                      <X aria-hidden size={16} />
                    </IconButton>
                  )}
                </div>
              ))}
            </div>

            <Button variant="link" disabled={options.length >= LIMITS.pollOptionsMax} onClick={() => setOptions([...options, ''])}>
              <Plus aria-hidden size={16} />
              {t('room.poll.addOption')}
            </Button>

            {duplicate && (
              <p role="alert" className="text-sm text-danger">
                {t('room.poll.duplicate')}
              </p>
            )}

            <Select
              label={t('room.poll.results')}
              hint={t(`room.poll.showResultsHint.${showResults}`)}
              value={showResults}
              onChange={(e) => setShowResults(e.target.value as ShowResults)}
            >
              {(['live', 'afterVote', 'afterClose'] as const).map((value) => (
                <option key={value} value={value}>
                  {t(`room.poll.showResults.${value}`)}
                </option>
              ))}
            </Select>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button type="submit" variant="primary" disabled={!question.trim() || filled.length < 2 || duplicate}>
                <Send aria-hidden size={16} />
                {t('room.poll.submit')}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
