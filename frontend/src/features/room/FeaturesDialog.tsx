/** What the room offers. Changes apply at once, for everyone. */
import { useTranslation } from 'react-i18next'
import { FEATURES, PULSE_KINDS } from '@lectureflow/shared/limits'
import { Dialog } from '../../components/ui/Dialog'
import { useRoomStore } from '../../store/room'

const box = 'flex min-h-11 items-center gap-3 text-sm'
const check = 'h-5 w-5 shrink-0 accent-indigo-600'

export function FeaturesDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const features = useRoomStore((state) => state.features)
  const kinds = useRoomStore((state) => state.pulse.kinds)
  const { setFeatures, setPulseKinds } = useRoomStore.getState()

  return (
    <Dialog title={t('room.features.title')} onClose={onClose}>
      <fieldset>
        <legend className="mb-1 text-sm text-muted">{t('room.features.hint')}</legend>
        {FEATURES.map((feature) => (
          <label key={feature} className={box}>
            <input
              type="checkbox"
              className={check}
              checked={features[feature]}
              onChange={(e) => void setFeatures({ [feature]: e.target.checked })}
            />
            {t(`room.features.${feature}`)}
          </label>
        ))}
      </fieldset>
      {features.pulse && (
        <fieldset className="mt-3 border-t border-line pt-3">
          <legend className="text-sm text-muted">{t('room.features.pulseKinds')}</legend>
          {PULSE_KINDS.map((kind) => (
            <label key={kind} className={box}>
              <input
                type="checkbox"
                className={check}
                checked={kinds.includes(kind)}
                // At least one has to stay.
                disabled={kinds.length === 1 && kinds[0] === kind}
                onChange={(e) =>
                  void setPulseKinds(e.target.checked ? [...kinds, kind] : kinds.filter((other) => other !== kind))
                }
              />
              {t(`room.pulse.${kind}`)}
            </label>
          ))}
        </fieldset>
      )}
    </Dialog>
  )
}
