import { useTranslation } from 'react-i18next'
import { useConfirmStore } from '../../store/useConfirmStore'
import { Button } from './Button'
import { Dialog } from './Dialog'

/** Shows the question of `confirm()`. Once in the page. */
export function ConfirmDialog() {
  const { t } = useTranslation()
  const pending = useConfirmStore((state) => state.pending)
  const answer = useConfirmStore((state) => state.answer)
  if (!pending) return null

  return (
    <Dialog role="alertdialog" title={t('common.confirmTitle')} onClose={() => answer(false)}>
      <p className="text-sm text-fg-soft">{pending.message}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {/* The harmless choice has the focus. */}
        <Button data-autofocus onClick={() => answer(false)}>
          {t('common.cancel')}
        </Button>
        <Button variant={pending.danger ? 'dangerSolid' : 'primary'} onClick={() => answer(true)}>
          {pending.confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}
