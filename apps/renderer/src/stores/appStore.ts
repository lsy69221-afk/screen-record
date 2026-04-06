import { create } from 'zustand'
import { SessionMeta, RenderProgress } from '@screen-record/shared-types'

type AppPage = 'home' | 'recording' | 'editor' | 'exporting'

interface AppState {
  page: AppPage
  sessions: SessionMeta[]
  activeSession: SessionMeta | null
  renderProgress: RenderProgress | null
  isRecording: boolean

  setPage: (page: AppPage) => void
  setSessions: (sessions: SessionMeta[]) => void
  setActiveSession: (session: SessionMeta | null) => void
  setRenderProgress: (progress: RenderProgress | null) => void
  setIsRecording: (v: boolean) => void
}

export const useAppStore = create<AppState>((set) => ({
  page: 'home',
  sessions: [],
  activeSession: null,
  renderProgress: null,
  isRecording: false,

  setPage: (page) => set({ page }),
  setSessions: (sessions) => set({ sessions }),
  setActiveSession: (session) => set({ activeSession: session }),
  setRenderProgress: (progress) => set({ renderProgress: progress }),
  setIsRecording: (v) => set({ isRecording: v }),
}))
