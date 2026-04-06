import { useAppStore } from './stores/appStore'
import HomePage from './pages/HomePage'
import RecordingPage from './pages/RecordingPage'
import EditorPage from './pages/EditorPage'
import ExportingPage from './pages/ExportingPage'
import AreaSelectorOverlay from './pages/AreaSelectorOverlay'

export default function App() {
  const page = useAppStore(s => s.page)

  // overlay 模式：全屏透明区域选择窗口
  if (new URLSearchParams(window.location.search).has('overlay')) {
    document.body.style.background = 'transparent'
    return <AreaSelectorOverlay />
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      {/* macOS 标题栏拖拽区域 */}
      <div className="h-8 w-full" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties} />

      <div className="flex-1 overflow-hidden">
        {page === 'home' && <HomePage />}
        {page === 'recording' && <RecordingPage />}
        {page === 'editor' && <EditorPage />}
        {page === 'exporting' && <ExportingPage />}
      </div>
    </div>
  )
}
