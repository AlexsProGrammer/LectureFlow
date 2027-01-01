/** The mood of the lecture: buttons for participants, bars for the host. */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CircleHelp, Lightbulb, Rabbit, Turtle } from 'lucide-react'
import { PULSE_MIN_PARTICIPANTS, type PulseKind } from '@lectureflow/shared/limits'
import { Button } from '../../components/ui/Button'
import { formatPercent } from '../../lib/format'
import { useRoomStore } from '../../store/room'

const ICONS = { tooFast: Rabbit, tooSlow: Turtle, example: Lightbulb, lost: CircleHelp, allGood: Check }
/** From this share on the host's bar stands out. */
const HIGHLIGHT_PERCENT = 25

/** The current time, moving on only while a press is still counting. */
function useNow(mine: Partial<Record<PulseKind, number>>) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    const next = Math.min(...Object.values(mine).filter((until) => until > Date.now()))
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setNow(Date.now()), next - Date.now() + 50)
    return () => clearTimeout(timer)
  }, [mine, now])
  return now
}

/** `large` fills the room when there is nothing else in it. */
export function PulseButtons({ large }: { large?: boolean }) {
  const { t } = useTranslation()
  const { kinds, mine } = useRoomStore((state) => state.pulse)
  const press = useRoomStore((state) => state.pressPulse)
  const now = useNow(mine)

  return (
    <div
      role="group"
      aria-label={t('room.pulse.title')}
      className={
        large
          ? 'm-auto grid w-full max-w-md grid-cols-2 gap-3 p-4'
          : 'grid shrink-0 auto-cols-fr grid-flow-col gap-1 border-b border-line bg-surface p-1'
      }
    >
      {kinds.map((kind) => {
        const Icon = ICONS[kind]
        const pressed = (mine[kind] ?? 0) > now
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={pressed}
            onClick={() => void press(kind)}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-center [overflow-wrap:anywhere] ${
              large ? 'min-h-24 px-1 text-base font-medium' : 'min-h-14 px-px text-[0.7rem] leading-tight sm:text-sm'
            } ${pressed ? 'bg-primary text-white' : 'bg-subtle text-fg-soft'}`}
          >
            <Icon aria-hidden className={large ? 'h-8 w-8' : 'h-5 w-5'} />
            {t(`room.pulse.${kind}`)}
          </button>
        )
      })}
    </div>
  )
}

export function PulseBars() {
  const { t, i18n } = useTranslation()
  const { kinds, summary } = useRoomStore((state) => state.pulse)
  const reset = useRoomStore((state) => state.resetPulse)
  if (!summary) return null
  const { active, counts, minParticipants } = summary
  const min = minParticipants ?? PULSE_MIN_PARTICIPANTS

  return (
    <div
      role="group"
      aria-label={t('room.pulse.title')}
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-1.5 text-xs"
    >
      <span className="shrink-0 font-semibold text-fg-soft" title={t('room.pulse.windowHint')}>
        {t('room.pulse.title')}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {kinds.map((kind) => {
          const count = counts ? counts[kind] : 0
          const percent = counts && active ? Math.min(100, Math.round((count / active) * 100)) : 0
          const high = !!counts && percent >= HIGHLIGHT_PERCENT
          const good = kind === 'allGood'
          const Icon = ICONS[kind]
          return (
            <div
              key={kind}
              data-high={high || undefined}
              className={`min-w-28 flex-1 rounded-lg border px-2 py-1 ${
                !counts
                  ? 'border-line bg-subtle/40 opacity-60'
                  : high
                    ? good
                      ? 'border-green-600 bg-success-soft'
                      : 'border-amber-600 bg-warning-soft font-semibold'
                    : 'border-line'
              }`}
            >
              <p className="flex items-center gap-1">
                <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{t(`room.pulse.${kind}`)}</span>
                <span className="shrink-0 tabular-nums">
                  {counts ? `${count} · ${formatPercent(percent, i18n.language)}` : '—'}
                </span>
              </p>
              <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded bg-subtle">
                <div
                  className={`h-full transition-[width] duration-300 ease-out ${
                    !counts ? 'bg-control' : high ? (good ? 'bg-green-600' : 'bg-amber-600') : 'bg-primary'
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
      {counts ? (
        <Button onClick={() => void reset()}>{t('room.pulse.reset')}</Button>
      ) : (
        <span className="shrink-0 rounded-full bg-subtle px-2.5 py-0.5 text-[0.7rem] text-muted">
          {t('room.pulse.belowThreshold', { min, active })}
        </span>
      )}
    </div>
  )
}
