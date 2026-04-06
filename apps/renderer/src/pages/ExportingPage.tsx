import { useEffect, useState } from 'react'
import { useAppStore } from '../stores/appStore'

export default function ExportingPage() {
  const { renderProgress, setPage, setRenderProgress } = useAppStore()
  const [outputPath, setOutputPath] = useState<string | null>(null)

  useEffect(() => {
    const cleanup = window.api.onRenderProgress((progress) => {
      setRenderProgress(progress)
    })
    window.api.onRenderDone((result) => {
      setOutputPath(result.output)
    })
    return cleanup
  }, [])

  const percentage = renderProgress?.percentage ?? 0
  const stage = renderProgress?.stage ?? 'compositing'

  const stageLabel: Record<string, string> = {
    compositing: '合成帧画面…',
    encoding: '编码视频…',
    done: '导出完成！',
    error: '导出失败',
  }

  const handleDone = () => {
    setRenderProgress(null)
    setPage('home')
  }

  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-center w-72">
        <div className="text-white text-base font-medium mb-4">
          {stageLabel[stage] ?? stage}
        </div>

        {renderProgress?.error && (
          <p className="text-red-400 text-sm mb-3 px-2">{renderProgress.error}</p>
        )}

        {stage !== 'error' && stage !== 'done' && (
          <>
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden mb-2">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${percentage}%`,
                  background: 'linear-gradient(90deg, #ff7b5a, #ff4d4c)',
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-gray-500">
              <span>{percentage}%</span>
              {renderProgress?.estimatedSeconds && (
                <span>剩余约 {renderProgress.estimatedSeconds}s</span>
              )}
            </div>
          </>
        )}

        {stage === 'done' && (
          <div className="flex flex-col items-center gap-3 mt-2">
            {outputPath && (
              <button
                onClick={() => window.api.revealInFinder(outputPath)}
                className="px-5 py-2 rounded-full text-sm text-white border border-white/20 hover:border-white/40 transition-colors"
              >
                在 Finder 中显示
              </button>
            )}
            <button
              onClick={handleDone}
              className="px-5 py-2 rounded-full text-sm text-gray-400 hover:text-gray-200 transition-colors"
            >
              完成
            </button>
          </div>
        )}

        {stage === 'error' && (
          <button
            onClick={() => {
              setRenderProgress(null)
              setPage('editor')
            }}
            className="mt-4 px-4 py-1.5 rounded-full text-sm text-gray-300 border border-white/20 hover:border-white/40 transition-colors"
          >
            返回编辑
          </button>
        )}
      </div>
    </div>
  )
}
