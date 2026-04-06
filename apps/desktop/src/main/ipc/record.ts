import { IpcMain, BrowserWindow, systemPreferences } from 'electron'
import { IPC, RecordOptions, MouseEvent } from '@screen-record/shared-types'
import { RecorderService } from '../services/RecorderService'

const recorder = new RecorderService()
let borderWindow: BrowserWindow | null = null

function showBorderWindow(area: { x: number; y: number; width: number; height: number }) {
  if (borderWindow) { borderWindow.close(); borderWindow = null }

  const html = `<!DOCTYPE html><html><head><style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{background:transparent;overflow:hidden}
    .border{position:fixed;inset:0;border:2px solid rgba(255,80,80,0.85);pointer-events:none}
    .label{position:fixed;top:6px;left:8px;color:rgba(255,80,80,0.9);font:12px/1 -apple-system,sans-serif;background:rgba(0,0,0,0.45);padding:2px 6px;border-radius:4px}
  </style></head><body>
    <div class="border"></div>
    <div class="label">${area.width} × ${area.height}</div>
  </body></html>`

  borderWindow = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  })
  borderWindow.setIgnoreMouseEvents(true)
  borderWindow.setContentProtection(true)
  borderWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  borderWindow.on('closed', () => { borderWindow = null })
}

export function registerRecordHandlers(ipcMain: IpcMain, win: BrowserWindow) {
  ipcMain.handle(IPC.RECORD_START, async (_event, options: RecordOptions) => {
    try {
      if (options.captureMic) {
        const status = await systemPreferences.askForMediaAccess('microphone')
        if (!status) {
          return { ok: false, error: 'Microphone permission denied' }
        }
      }
      await recorder.start(options)
      if (options.captureArea) {
        showBorderWindow(options.captureArea)
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.RECORD_STOP, async () => {
    try {
      if (borderWindow) { borderWindow.close(); borderWindow = null }
      const result = await recorder.stop()
      return { ok: true, ...result }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.RECORD_STATUS, () => {
    return recorder.getStatus()
  })
}
