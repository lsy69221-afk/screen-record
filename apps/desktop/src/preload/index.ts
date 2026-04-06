import { contextBridge, ipcRenderer } from 'electron'

// 内联 IPC 通道名，避免在沙盒环境中 require workspace 包
const IPC = {
  RECORD_START: 'record:start',
  RECORD_STOP: 'record:stop',
  RECORD_STATUS: 'record:status',
  RENDER_START: 'render:start',
  RENDER_PROGRESS: 'render:progress',
  RENDER_DONE: 'render:done',
  SESSION_LIST: 'session:list',
  SESSION_GET: 'session:get',
} as const

contextBridge.exposeInMainWorld('api', {
  // 录制
  recordStart: (options: unknown) => ipcRenderer.invoke(IPC.RECORD_START, options),
  recordStop: () => ipcRenderer.invoke(IPC.RECORD_STOP),
  recordStatus: () => ipcRenderer.invoke(IPC.RECORD_STATUS),

  // 渲染
  renderStart: (sessionId: string, background: unknown) =>
    ipcRenderer.invoke(IPC.RENDER_START, { sessionId, background }),
  onRenderProgress: (cb: (progress: unknown) => void) => {
    ipcRenderer.on(IPC.RENDER_PROGRESS, (_e, progress) => cb(progress))
    return () => ipcRenderer.removeAllListeners(IPC.RENDER_PROGRESS)
  },
  onRenderDone: (cb: (result: { output: string }) => void) => {
    ipcRenderer.once(IPC.RENDER_DONE, (_e, result) => cb(result))
  },

  // Session
  sessionList: () => ipcRenderer.invoke(IPC.SESSION_LIST),
  sessionGet: (id: string) => ipcRenderer.invoke(IPC.SESSION_GET, id),

  // 区域选择
  openAreaSelector: () => ipcRenderer.invoke('area-selector:open'),
  submitArea: (area: { x: number; y: number; width: number; height: number } | null) =>
    ipcRenderer.send('area-selector:result', area),

  // 文件操作
  revealInFinder: (filePath: string) => ipcRenderer.invoke('shell:revealInFinder', filePath),
})
