import { useRef, useEffect, useState } from 'react'
import { useAppStore } from '../stores/appStore'
import { BackgroundConfig } from '@screen-record/shared-types'

const DEFAULT_BACKGROUND: BackgroundConfig = {
  type: 'gradient',
  from: '#1a1a2e',
  to: '#16213e',
  padding: 40,
  borderRadius: 12,
  shadow: true,
}

export default function EditorPage() {
  const { activeSession, setPage, setRenderProgress } = useAppStore()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [background, setBackground] = useState<BackgroundConfig>(DEFAULT_BACKGROUND)

  if (!activeSession) {
    setPage('home')
    return null
  }

  const handleExport = async () => {
    setRenderProgress({ stage: 'compositing', currentFrame: 0, totalFrames: 0, percentage: 0 })
    setPage('exporting')
    window.api.renderStart(activeSession.id, background)
  }

  const videoSrc = `file://${activeSession.rawVideoPath}`

  return (
    <div className="h-full flex flex-col">
      {/* 顶栏 */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button
          onClick={() => setPage('home')}
          className="text-gray-400 hover:text-white text-sm transition-colors"
        >
          ← 返回
        </button>
        <span className="text-sm text-gray-300">
          {new Date(activeSession.startTime).toLocaleString('zh-CN')}
        </span>
        <button
          onClick={handleExport}
          className="px-5 py-2 rounded-full text-white text-sm font-medium transition-opacity hover:opacity-90"
          style={{ background: 'linear-gradient(135deg, #ff7b5a, #ff4d4c)' }}
        >
          导出视频
        </button>
      </div>

      {/* 预览区域 */}
      <div className="flex-1 flex items-center justify-center bg-black/40 overflow-hidden">
        <video
          ref={videoRef}
          src={videoSrc}
          controls
          className="max-w-full max-h-full rounded-lg"
          style={{ maxHeight: 'calc(100% - 24px)' }}
        />
      </div>

      {/* 背景效果配置栏 */}
      <div className="border-t border-white/10 px-6 py-3 flex items-center gap-5 flex-wrap">
        {/* 类型切换 */}
        <div className="flex gap-1">
          {(['solid', 'gradient'] as const).map(t => (
            <button
              key={t}
              onClick={() => setBackground(b => ({ ...b, type: t }))}
              className={`px-3 py-1 rounded-full text-xs transition-colors ${
                background.type === t
                  ? 'bg-white/20 text-white'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {t === 'solid' ? '纯色' : '渐变'}
            </button>
          ))}
        </div>

        {/* 颜色选择 */}
        {background.type === 'solid' ? (
          <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
            颜色
            <input
              type="color"
              value={background.color ?? '#1a1a2e'}
              onChange={e => setBackground(b => ({ ...b, color: e.target.value }))}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            />
          </label>
        ) : (
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
              起始
              <input
                type="color"
                value={background.from ?? '#1a1a2e'}
                onChange={e => setBackground(b => ({ ...b, from: e.target.value }))}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
              结束
              <input
                type="color"
                value={background.to ?? '#16213e'}
                onChange={e => setBackground(b => ({ ...b, to: e.target.value }))}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              />
            </label>
          </div>
        )}

        {/* 留白 */}
        <label className="flex items-center gap-2 text-xs text-gray-400">
          留白
          <input
            type="range" min="0" max="80" value={background.padding}
            onChange={e => setBackground(b => ({ ...b, padding: Number(e.target.value) }))}
            className="w-20 accent-orange-400"
          />
          <span className="w-8 text-gray-500">{background.padding}px</span>
        </label>

        {/* 圆角 */}
        <label className="flex items-center gap-2 text-xs text-gray-400">
          圆角
          <input
            type="range" min="0" max="24" value={background.borderRadius}
            onChange={e => setBackground(b => ({ ...b, borderRadius: Number(e.target.value) }))}
            className="w-20 accent-orange-400"
          />
          <span className="w-8 text-gray-500">{background.borderRadius}px</span>
        </label>

        {/* 阴影 */}
        <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={background.shadow}
            onChange={e => setBackground(b => ({ ...b, shadow: e.target.checked }))}
            className="accent-orange-400"
          />
          阴影
        </label>
      </div>

      {/* 元信息栏 */}
      <div className="h-10 border-t border-white/10 flex items-center px-6 gap-4 text-gray-600 text-xs">
        <span>{activeSession.width} × {activeSession.height}</span>
        <span>·</span>
        <span>{activeSession.fps} fps</span>
        {activeSession.endTime && (
          <>
            <span>·</span>
            <span>{((activeSession.endTime - activeSession.startTime) / 1000).toFixed(1)}s</span>
          </>
        )}
      </div>
    </div>
  )
}
