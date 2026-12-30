import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useRoomStore } from '../../store/room'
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
  const button = 'rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50'

  return (
    <div className="flex gap-2">
      <button type="button" className={button} onClick={() => void (poll.closed ? reopenPoll(poll.id) : closePoll(poll.id))}>
        {t(poll.closed ? 'room.poll.reopen' : 'room.poll.close')}
      </button>
      <button
        type="button"
        className={button}
        onClick={() => {
          if (window.confirm(t('room.poll.deleteConfirm'))) void deletePoll(poll.id)
        }}
      >
        {t('room.poll.delete')}
      </button>
    </div>
  )
}

function PollCard({ poll, initiallyOpen }: { poll: Poll; initiallyOpen: boolean }) {
  const { t } = useTranslation()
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
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <button
        type="button"
        onClick={() => setToggled(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <h3 className="min-w-0 [overflow-wrap:anywhere] font-semibold text-gray-900">{poll.question}</h3>
        <span className="flex shrink-0 items-center gap-2 text-xs text-gray-500">
          {poll.closed && <span className="rounded bg-gray-200 px-1.5 py-0.5">{t('room.poll.closed')}</span>}
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-2">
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
                className={`relative w-full text-left rounded-lg border px-4 py-2.5 text-sm transition-all overflow-hidden ${
                  mayVote
                    ? 'border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50'
                    : own
                      ? 'border-indigo-500 cursor-default'
                      : 'border-gray-200 cursor-default'
                }`}
              >
                {poll.counts && (
                  <span
                    className="absolute inset-y-0 left-0 bg-blue-100 transition-all duration-300"
                    style={{ width: `${percentage}%` }}
                  />
                )}
                <span className="relative z-10 flex items-center justify-between">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
                  {poll.counts && (
                    <span className="text-xs text-gray-500 ml-2 shrink-0">
                      {votes} ({Math.round(percentage)}%)
                    </span>
                  )}
                </span>
              </button>
            )
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
            <span>
              {poll.total !== null
                ? t('room.poll.votes', { count: poll.total })
                : poll.showResults === 'afterClose' && t('room.poll.resultsLater')}
              {poll.hasVoted && ` · ${t('room.poll.voted')}`}
            </span>
            {isHost && <HostActions poll={poll} />}
          </div>
        </div>
      )}
    </div>
  )
}

export function PollBoard() {
  const polls = useRoomStore((state) => state.polls)

  if (polls.length === 0) return null

  // The newest open poll is shown in full and first, the others are folded.
  const newestFirst = [...polls].reverse()
  const current = newestFirst.find((poll) => !poll.closed)
  const ordered = current ? [current, ...newestFirst.filter((poll) => poll !== current)] : newestFirst

  return (
    <div className="max-h-[40vh] overflow-y-auto px-4 py-3 space-y-3 bg-gray-50 border-b border-gray-200 shrink-0">
      {ordered.map((poll) => (
        // A new key when it becomes the current one, so that it opens.
        <PollCard key={`${poll.id}:${poll === current}`} poll={poll} initiallyOpen={poll === current} />
      ))}
    </div>
  )
}
