import { RecordOptions, SessionMeta, BackgroundConfig, RenderProgress, CaptureArea } from '@screen-record/shared-types'

declare global {
  interface Window {
    api: {
      recordStart: (options: RecordOptions) => Promise<{ ok: boolean; error?: string }>
      recordStop: () => Promise<{ ok: boolean; sessionId?: string; error?: string }>
      recordStatus: () => Promise<{ isRecording: boolean; sessionId: string | null }>
      renderStart: (sessionId: string, background: BackgroundConfig) => Promise<{ ok: boolean; output?: string; error?: string }>
      onRenderProgress: (cb: (progress: RenderProgress) => void) => () => void
      onRenderDone: (cb: (result: { output: string }) => void) => void
      sessionList: () => Promise<SessionMeta[]>
      sessionGet: (id: string) => Promise<SessionMeta | null>
      openAreaSelector: () => Promise<CaptureArea | null>
      submitArea: (area: CaptureArea | null) => void
      revealInFinder: (filePath: string) => Promise<void>
    }
  }
}
