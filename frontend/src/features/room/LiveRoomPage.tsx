import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useRoomStore } from '../../store/room'
import { PollBoard } from './PollBoard'
import { Chatwall } from './Chatwall'
import { CreatePollModal } from './CreatePollModal'
import { StudentQuizView } from './quiz/StudentQuizView'
import { AdminQuizControl } from './quiz/AdminQuizControl'

export function LiveRoomPage() {
  const { code } = useParams<{ code: string }>()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const connectToRoom = useRoomStore((state) => state.connectToRoom)
  const disconnect = useRoomStore((state) => state.disconnect)
  const status = useRoomStore((state) => state.status)
  const room = useRoomStore((state) => state.room)
  const participants = useRoomStore((state) => state.participants)
  const quiz = useRoomStore((state) => state.quiz)
  const isHost = useRoomStore((state) => state.isHost)
  const [activeTab, setActiveTab] = useState<'chatwall' | 'quiz'>('chatwall')

  useEffect(() => {
    if (!code) {
      navigate('/', { replace: true })
      return
    }

    connectToRoom(code)

    return () => {
      disconnect()
    }
  }, [code, connectToRoom, disconnect, navigate])

  if (status === 'notFound' || status === 'closed') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl text-center">
          <h1 className="text-2xl font-bold text-red-600 mb-4">{t(status === 'closed' ? 'room.closed' : 'room.notFound')}</h1>
          <button
            onClick={() => navigate('/', { replace: true })}
            className="rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white transition hover:bg-indigo-700"
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    )
  }

  if (status === 'connecting') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
          <p className="mt-4 text-gray-600">{t('room.connecting')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      {status === 'reconnecting' && (
        <div role="alert" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          {t('room.reconnecting')}
        </div>
      )}
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shrink-0">
        <h1 className="min-w-0 truncate text-lg font-bold text-gray-900">
          {room?.name || t('room.title')} — {code?.toUpperCase()}
        </h1>
        <div className="flex items-center gap-3">
          {isHost && participants !== null && (
            <span className="text-sm text-gray-500">{t('room.participants', { count: participants })}</span>
          )}
          {!quiz && <CreatePollModal />}
        </div>
      </header>

      <div className="bg-white border-b border-gray-200 px-4 flex shrink-0">
        <button
          onClick={() => setActiveTab('chatwall')}
          className={`px-4 py-3 text-sm font-medium border-b-2 transition ${
            activeTab === 'chatwall'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          {t('room.tabs.chatwall')}
        </button>
        <button
          onClick={() => setActiveTab('quiz')}
          className={`px-4 py-3 text-sm font-medium border-b-2 transition ${
            activeTab === 'quiz'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          {t('room.tabs.quiz')}
        </button>
      </div>

      <div className="flex-1 overflow-hidden">
        {activeTab === 'chatwall' ? (
          <div className="flex flex-col h-full">
            <PollBoard />
            <Chatwall />
          </div>
        ) : (
          isHost ? <AdminQuizControl /> : <StudentQuizView />
        )}
      </div>
    </div>
  )
}
