import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { formatPercent } from '../../lib/format'
import { useRoomStore } from '../../store/room'
import { confirm } from '../../store/useConfirmStore'
import { CreatePoll } from './CreatePoll'
import type { Poll } from './types'

// The own choice is only remembered to show it; the server decides who has voted.
const choiceKey = (pollId: string) => `lf-poll-choice:${pollId}`
function readChoice(pollId: string) {
  try {
    return localStorage.getItem(choiceKey(pollId))
  } catch {
    return null
  }
}
function saveChoice(pollId: string, optionId: string) {
  try {
    localStorage.setItem(choiceKey(pollId), optionId)
  } catch {
    // Storage is blocked: the choice is not highlighted after a reload.
  }
}

function HostActions({ poll }: { poll: Poll }) {
  const { t } = useTranslation()
  const closePoll = useRoomStore((state) => state.closePoll)
  const reopenPoll = useRoomStore((state) => state.reopenPoll)
  const deletePoll = useRoomStore((state) => state.deletePoll)
  const setPresent = useRoomStore((state) => state.setPresent)
  const present = useRoomStore((state) => state.present)

  const resultsAlwaysOn = poll.closed || poll.showResults === 'live'
  const showingThisOnScreen = present?.view === 'poll' && (present.pollId === poll.id || present.pollId === null)
  const resultsOnScreen = resultsAlwaysOn || (showingThisOnScreen && !!present?.showPollResults)

  const remove = async () => {
    const message = t('room.poll.deleteConfirm')
    if (await confirm({ message, confirmLabel: t('common.delete'), danger: true })) await deletePoll(poll.id)
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => void setPresent({ view: 'poll', pollId: poll.id })}>{t('present.show')}</Button>
      {present && !resultsAlwaysOn && (
        <Button
          aria-pressed={resultsOnScreen}
          onClick={() => void setPresent({ view: 'poll', pollId: poll.id, showPollResults: !resultsOnScreen })}
        >
          {resultsOnScreen ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}
          {t(resultsOnScreen ? 'present.hideResults' : 'present.showResults')}
        </Button>
      )}
      <Button onClick={() => void (poll.closed ? reopenPoll(poll.id) : closePoll(poll.id))}>
        {t(poll.closed ? 'room.poll.reopen' : 'room.poll.close')}
      </Button>
      <Button onClick={() => void remove()}>{t('room.poll.delete')}</Button>
    </div>
  )
}

function PollCard({ poll, initiallyOpen }: { poll: Poll; initiallyOpen: boolean }) {
  const { t, i18n } = useTranslation()
  const votePoll = useRoomStore((state) => state.votePoll)
  const isHost = useRoomStore((state) => state.isHost)
  const [toggled, setToggled] = useState<boolean | null>(null)
  const [choice, setChoice] = useState(() => readChoice(poll.id))
  const [sending, setSending] = useState(false)
  const open = toggled ?? initiallyOpen
  const mayVote = !isHost && !poll.hasVoted && !poll.closed

  const vote = async (optionId: string) => {
    setSending(true)
    if (await votePoll(poll.id, optionId)) {
      saveChoice(poll.id, optionId)
      setChoice(optionId)
    }
    setSending(false)
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <button
        type="button"
        onClick={() => setToggled(!open)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded text-left"
      >
        <h2 className="min-w-0 font-semibold [overflow-wrap:anywhere]">{poll.question}</h2>
        <span className="flex shrink-0 items-center gap-2 text-muted">
          {poll.closed && <Badge>{t('room.poll.closed')}</Badge>}
          {open ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
        </span>
      </button>

      {open && (
        <div className="mt-2 space-y-2">
          {poll.options.map(({ id, text }) => {
            const votes = poll.counts?.[id] ?? 0
            const percentage = poll.total ? (votes / poll.total) * 100 : 0
            const own = poll.hasVoted && choice === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => void vote(id)}
                disabled={!mayVote || sending}
                aria-pressed={own}
                className={`relative min-h-11 w-full overflow-hidden rounded-lg border px-4 py-2 text-left text-sm ${
                  mayVote
                    ? 'border-control hover:border-primary-text hover:bg-primary-soft'
                    : own
                      ? 'cursor-default border-2 border-primary-text'
                      : 'cursor-default border-line'
                }`}
              >
                {poll.counts && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-primary-soft transition-all duration-300"
                    style={{ width: `${percentage}%` }}
                  />
                )}
                <span className="relative z-10 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                    {own && <Check aria-hidden className="h-4 w-4 shrink-0 text-primary-text" />}
                    {text}
                  </span>
                  {poll.counts && (
                    <span className="shrink-0 text-xs tabular-nums text-fg-soft">
                      {votes} ({formatPercent(percentage, i18n.language)})
                    </span>
                  )}
                </span>
              </button>
            )
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {[
                poll.total !== null
                  ? t('room.poll.votes', { count: poll.total })
                  : poll.showResults === 'afterClose' && t('room.poll.resultsLater'),
                poll.hasVoted && t('room.poll.voted'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {isHost && <HostActions poll={poll} />}
          </div>
        </div>
      )}
    </div>
  )
}

/** `fill`: the polls are all there is in this part of the room. */
export function PollBoard({ fill }: { fill?: boolean }) {
  const { t } = useTranslation()
  const polls = useRoomStore((state) => state.polls)
  const isHost = useRoomStore((state) => state.isHost)

  if (polls.length === 0) {
    if (!fill) return null
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-4 py-12 text-center">
        <p className="text-muted">{t('room.poll.none')}</p>
        {isHost && <CreatePoll />}
      </div>
    )
  }

  // The newest open poll is shown in full and first, the others are folded.
  const newestFirst = [...polls].reverse()
  const current = newestFirst.find((poll) => !poll.closed)
  const ordered = current ? [current, ...newestFirst.filter((poll) => poll !== current)] : newestFirst

  return (
    <div
      tabIndex={0}
      className={`space-y-3 overflow-y-auto bg-canvas px-4 py-3 ${fill ? 'min-h-0 flex-1' : 'max-h-[40dvh] shrink-0 border-b border-line'}`}
    >
      {ordered.map((poll) => (
        // A new key when it becomes the current one, so that it opens.
        <PollCard key={`${poll.id}:${poll === current}`} poll={poll} initiallyOpen={poll === current} />
      ))}
    </div>
  )
}
