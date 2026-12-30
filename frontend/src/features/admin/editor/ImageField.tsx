import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2, Upload } from 'lucide-react'
import type { Media } from '@lectureflow/shared/quiz'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { useConfigStore } from '../../../store/useConfigStore'
import { label } from './styles'

interface ImageFieldProps {
  media: Media | null
  onChange: (media: Media | null) => void
  /** Saving has to wait for a running upload. */
  onUploading: (running: boolean) => void
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function ImageField({ media, onChange, onUploading }: ImageFieldProps) {
  const { t } = useTranslation()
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
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (event) => setProgress(event.progress ?? 0),
      })
      onChange(res.data)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setProgress(null)
      onUploading(false)
    }
  }

  return (
    <div>
      <span className={label}>{t('admin.quizEditor.image')}</span>
      {media && (
        <img
          src={media.url}
          width={media.width}
          height={media.height}
          alt={t('admin.quizEditor.image')}
          className="mb-2 h-auto max-h-32 w-auto max-w-full rounded-lg border border-gray-200"
        />
      )}
      <div className="flex flex-wrap items-center gap-4">
        {uploadsEnabled && <label className="flex cursor-pointer items-center gap-2 text-sm text-indigo-600 transition focus-within:ring-2 focus-within:ring-indigo-300 hover:text-indigo-800">
          <Upload className="h-4 w-4" />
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
        </label>}
        {media && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="flex items-center gap-1 text-sm text-red-600 hover:text-red-800"
          >
            <Trash2 className="h-4 w-4" />
            {t('admin.quizEditor.removeImage')}
          </button>
        )}
      </div>
      {progress !== null && (
        <progress value={progress} max={1} aria-label={t('admin.quizEditor.uploading')} className="mt-2 h-2 w-full" />
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}
