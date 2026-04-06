import { useEffect } from 'react'
import { useAppStore } from '../stores/appStore'

export default function HomePage() {
  const { sessions, setSessions, setPage, setActiveSession } = useAppStore()

  useEffect(() => {
    window.api?.sessionList().then(setSessions)
  }, [])

  const handleNewRecording = () => {
    setPage('recording')
  }

  return (
    <div className="h-full flex flex-col p-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-white">AutoDemo</h1>
        <p className="text-sm text-gray-400 mt-1">将操作行为转化为演示视频</p>
      </div>

      {/* 新建录制 */}
      <button
        onClick={handleNewRecording}
        className="w-full max-w-sm mx-auto py-4 rounded-2xl text-white font-medium text-base transition-opacity hover:opacity-90 active:opacity-80 mb-8"
        style={{ background: 'linear-gradient(135deg, #ff7b5a, #ff4d4c)' }}
      >
        + 新建录制
      </button>

      {/* 历史记录 */}
      <div className="flex-1 overflow-y-auto">
        <h2 className="text-sm font-medium text-gray-400 mb-3">最近录制</h2>
        {sessions.length === 0 ? (
          <div className="text-center text-gray-600 py-16 text-sm">
            还没有录制记录
          </div>
        ) : (
          <div className="space-y-2">
            {sessions.map(session => (
              <button
                key={session.id}
                onClick={() => { setActiveSession(session); setPage('editor') }}
                className="w-full text-left p-4 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
              >
                <div className="text-sm text-white font-medium">
                  {new Date(session.startTime).toLocaleString('zh-CN')}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {session.width}×{session.height} · {session.fps}fps
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
