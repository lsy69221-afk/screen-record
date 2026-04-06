import { useState, useEffect, useRef } from 'react'
import { useAppStore } from '../stores/appStore'
import { CaptureArea } from '@screen-record/shared-types'

export default function RecordingPage() {
  const { setPage, setActiveSession, setIsRecording } = useAppStore()
  const [countdown, setCountdown] = useState(3)
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'recording'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [captureArea, setCaptureArea] = useState<CaptureArea | null>(null)
  const [hideCursor, setHideCursor] = useState(false)
  const [captureSystemAudio, setCaptureSystemAudio] = useState(true)
  const [captureMic, setCaptureMic] = useState(false)
  const captureAreaRef = useRef<CaptureArea | null>(null)

  // 倒计时
  useEffect(() => {
    if (phase !== 'countdown') return
    if (countdown <= 0) {
      startRecording()
      return
    }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [countdown, phase])

  // 录制计时
  useEffect(() => {
    if (phase !== 'recording') return
    const t = setInterval(() => setElapsed(e => e + 1), 1000)
    return () => clearInterval(t)
  }, [phase])

  async function selectArea() {
    const area = await window.api?.openAreaSelector()
    setCaptureArea(area)
    captureAreaRef.current = area
  }

  function beginCountdown() {
    setCountdown(3)
    setPhase('countdown')
  }

  async function startRecording() {
    setPhase('recording')
    setIsRecording(true)
    await window.api?.recordStart({
      width: 1920,
      height: 1080,
      fps: 60,
      outputDir: '',
      captureArea: captureAreaRef.current ?? undefined,
      hideCursor,
      captureSystemAudio,
      captureMic,
    })
  }

  async function stopRecording() {
    const result = await window.api?.recordStop()
    setIsRecording(false)
    setPhase('idle')
    if (result?.ok && result.sessionId) {
      const session = await window.api?.sessionGet(result.sessionId)
      if (session) {
        setActiveSession(session)
        setPage('editor')
      }
    }
  }

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  return (
    <div className="h-full flex items-center justify-center">
      {phase === 'idle' && (
        <div className="text-center">
          <button
            onClick={selectArea}
            className="mb-4 px-4 py-1.5 rounded-full text-xs text-gray-400 border border-white/15 hover:border-white/30 hover:text-gray-200 transition-colors"
          >
            {captureArea ? `选区 ${captureArea.width}×${captureArea.height} · 重新选择` : '选择录制区域（默认全屏）'}
          </button>
          <br />
          <label className="inline-flex items-center gap-2 text-xs text-gray-500 cursor-pointer select-none mb-4">
            <input
              type="checkbox"
              checked={hideCursor}
              onChange={e => setHideCursor(e.target.checked)}
              className="accent-orange-400"
            />
            不录制鼠标
          </label>
          <br />
          <label className="inline-flex items-center gap-2 text-xs text-gray-500 cursor-pointer select-none mb-2">
            <input
              type="checkbox"
              checked={captureSystemAudio}
              onChange={e => setCaptureSystemAudio(e.target.checked)}
              className="accent-orange-400"
            />
            录制系统音频
          </label>
          <br />
          <label className="inline-flex items-center gap-2 text-xs text-gray-500 cursor-pointer select-none mb-4">
            <input
              type="checkbox"
              checked={captureMic}
              onChange={e => setCaptureMic(e.target.checked)}
              className="accent-orange-400"
            />
            录制麦克风
          </label>
          <br />
          <button
            onClick={beginCountdown}
            className="mt-2 px-8 py-3 rounded-full text-white text-sm font-medium transition-opacity hover:opacity-90"
            style={{ background: 'linear-gradient(135deg, #ff7b5a, #ff4d4c)' }}
          >
            开始录制
          </button>
        </div>
      )}

      {phase === 'countdown' && (
        <div className="text-center">
          <div
            className="text-9xl font-bold tabular-nums"
            style={{ background: 'linear-gradient(135deg, #ff7b5a, #ff4d4c)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
          >
            {countdown}
          </div>
          <p className="text-gray-400 mt-4 text-sm">即将开始录制</p>
          {captureArea && (
            <p className="text-gray-500 text-xs mt-2">{captureArea.width} × {captureArea.height} 选区</p>
          )}
        </div>
      )}

      {phase === 'recording' && (
        <div className="text-center">
          <div className="flex items-center gap-3 mb-6">
            <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
            <span className="text-white text-lg font-mono">{formatTime(elapsed)}</span>
          </div>
          {captureArea && (
            <p className="text-gray-500 text-xs mb-4">
              {captureArea.width} × {captureArea.height} 选区
            </p>
          )}
          <button
            onClick={stopRecording}
            className="px-8 py-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
          >
            停止录制
          </button>
        </div>
      )}
    </div>
  )
}
