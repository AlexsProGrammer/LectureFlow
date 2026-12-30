import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2, Upload } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import type { Media, QuizProblem } from '@lectureflow/shared/quiz'
import { Button } from '../../../components/ui/Button'
import { buttonClass } from '../../../components/ui/styles'
import { FieldProblem } from './FieldProblem'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { useConfigStore } from '../../../store/useConfigStore'
import { input, label } from './styles'

interface ImageFieldProps {
  media: Media | null
  onChange: (media: Media | null) => void
  alt: string
  onAltChange: (alt: string) => void
  altProblem?: QuizProblem
  /** Saving has to wait for a running upload. */
  onUploading: (running: boolean) => void
  /** A pasted screenshot becomes the image. */
  paste?: boolean
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function ImageField({ media, onChange, alt, onAltChange, altProblem, onUploading, paste }: ImageFieldProps) {
  const { t } = useTranslation()
  const altId = useId()
  const { uploadsEnabled, maxUploadMb } = useConfigStore()
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const upload = async (file: File) => {
    // Checked again by the server; this only spares the wait.
    if (!ACCEPTED.includes(file.type)) return setError(t('errors.INVALID_IMAGE'))
    if (file.size > maxUploadMb * 1024 * 1024) return setError(t('errors.PAYLOAD_TOO_LARGE'))

    const form = new FormData()
    form.append('file', file)
    setError(null)
    setProgress(0)
    onUploading(true)
    try {
      const res = await api.post<Media>('/media', form, {
        onUploadProgress: setProgress,
      })
      onChange(res.data)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setProgress(null)
      onUploading(false)
    }
  }

  useEffect(() => {
    if (!paste || !uploadsEnabled) return
    const pasted = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((entry) => entry.type.startsWith('image/'))
      if (!file || progress !== null) return
      event.preventDefault()
      void upload(file)
    }
    document.addEventListener('paste', pasted)
    return () => document.removeEventListener('paste', pasted)
  })

  return (
    <div>
      <span className={label}>{t('admin.quizEditor.image')}</span>
      {media && (
        <>
          <img
            src={media.url}
            width={media.width}
            height={media.height}
            alt={alt || t('admin.quizEditor.image')}
            className="mb-2 h-auto max-h-32 w-auto max-w-full rounded-lg border border-line"
          />
          <label className="mb-2 block">
            <span className={label}>{t('admin.quizEditor.imageAlt')}</span>
            <input
              type="text"
              value={alt}
              onChange={(e) => onAltChange(e.target.value)}
              maxLength={LIMITS.imageAlt}
              aria-invalid={!!altProblem}
              aria-describedby={altProblem ? `${altId}-problem` : `${altId}-hint`}
              className={input}
            />
          </label>
          <p id={`${altId}-hint`} className="mb-2 text-xs text-muted">
            {t('admin.quizEditor.imageAltHint')}
          </p>
          <FieldProblem problem={altProblem} id={`${altId}-problem`} />
        </>
      )}
      <div className="flex flex-wrap items-center gap-4">
        {uploadsEnabled && (
          <label className={buttonClass('secondary', 'cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-primary-text')}>
            <Upload aria-hidden className="h-4 w-4" />
            {t(media ? 'admin.quizEditor.replaceImage' : 'admin.quizEditor.addImage')}
            <input
              type="file"
              accept={ACCEPTED.join(',')}
              disabled={progress !== null}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                // So that choosing the same file again counts.
                e.target.value = ''
                if (file) void upload(file)
              }}
            />
          </label>
        )}
        {media && (
          <Button variant="danger" onClick={() => onChange(null)}>
            <Trash2 aria-hidden className="h-4 w-4" />
            {t('admin.quizEditor.removeImage')}
          </Button>
        )}
      </div>
      {paste && uploadsEnabled && <p className="mt-1 text-xs text-muted">{t('admin.quizEditor.pasteHint')}</p>}
      {progress !== null && (
        <progress value={progress} max={1} aria-label={t('admin.quizEditor.uploading')} className="mt-2 h-2 w-full" />
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
