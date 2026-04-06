import { useState, useEffect, useCallback } from 'react'

interface Pos { x: number; y: number }

export default function AreaSelectorOverlay() {
  const [start, setStart] = useState<Pos | null>(null)
  const [current, setCurrent] = useState<Pos | null>(null)
  const [done, setDone] = useState(false)

  const rect = start && current ? {
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    w: Math.abs(current.x - start.x),
    h: Math.abs(current.y - start.y),
  } : null

  const cancel = useCallback(() => {
    window.api.submitArea(null)
  }, [])

  const confirm = useCallback(() => {
    if (!rect || rect.w < 10 || rect.h < 10) return
    setDone(true)
    window.api.submitArea({ x: rect.x, y: rect.y, width: rect.w, height: rect.h })
  }, [rect])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
      if (e.key === 'Enter') confirm()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cancel, confirm])

  if (done) return null

  return (
    <div
      className="fixed inset-0 select-none"
      style={{ cursor: start ? 'crosshair' : 'crosshair' }}
      onMouseDown={e => { setStart({ x: e.clientX, y: e.clientY }); setCurrent({ x: e.clientX, y: e.clientY }) }}
      onMouseMove={e => { if (start) setCurrent({ x: e.clientX, y: e.clientY }) }}
      onMouseUp={() => { if (rect && rect.w > 10 && rect.h > 10) setDone(false) }}
    >
      {/* 四块遮罩，镂空选区 */}
      {rect ? (
        <>
          {/* 上 */}
          <div className="fixed bg-black/50" style={{ left: 0, top: 0, right: 0, height: rect.y }} />
          {/* 下 */}
          <div className="fixed bg-black/50" style={{ left: 0, top: rect.y + rect.h, right: 0, bottom: 0 }} />
          {/* 左 */}
          <div className="fixed bg-black/50" style={{ left: 0, top: rect.y, width: rect.x, height: rect.h }} />
          {/* 右 */}
          <div className="fixed bg-black/50" style={{ left: rect.x + rect.w, top: rect.y, right: 0, height: rect.h }} />
          {/* 选区边框 */}
          <div
            className="fixed border border-white/80 pointer-events-none"
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
          >
            {/* 尺寸标注 */}
            <span className="absolute top-1 left-1 text-white text-xs bg-black/50 px-1 rounded">
              {rect.w} × {rect.h}
            </span>
          </div>
          {/* 确认按钮 */}
          {rect.w > 60 && rect.h > 40 && (
            <div
              className="fixed flex gap-2"
              style={{ left: rect.x + rect.w - 120, top: rect.y + rect.h + 8 }}
            >
              <button
                className="px-3 py-1 rounded text-xs text-gray-300 bg-black/60 hover:bg-black/80 transition-colors"
                onClick={e => { e.stopPropagation(); cancel() }}
              >
                取消
              </button>
              <button
                className="px-3 py-1 rounded text-xs text-white transition-opacity hover:opacity-90"
                style={{ background: 'linear-gradient(135deg, #ff7b5a, #ff4d4c)' }}
                onClick={e => { e.stopPropagation(); confirm() }}
              >
                确认
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center bg-black/60 px-5 py-3 rounded-xl backdrop-blur-sm">
            <p className="text-white text-sm mb-1">拖拽选择录制区域</p>
            <p className="text-gray-400 text-xs">按 ESC 取消</p>
          </div>
        </div>
      )}
    </div>
  )
}
