import { app, BrowserWindow, ipcMain, screen } from 'electron'
import * as path from 'path'
import { registerRecordHandlers } from './ipc/record'
import { registerRenderHandlers } from './ipc/render'
import { registerSessionHandlers } from './ipc/session'

const isDev = process.env.NODE_ENV === 'development'

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1a1a1a',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: !isDev,
    },
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    win.loadFile(path.join(__dirname, '../../renderer/dist/index.html'))
  }

  return win
}

app.whenReady().then(() => {
  const win = createWindow()

  registerRecordHandlers(ipcMain, win)
  registerRenderHandlers(ipcMain, win)
  registerSessionHandlers(ipcMain)

  // 录制区域选择 overlay
  ipcMain.handle('area-selector:open', () => {
    const { width, height } = screen.getPrimaryDisplay().bounds
    const overlay = new BrowserWindow({
      x: 0, y: 0, width, height,
      frame: false,
      transparent: true,
      hasShadow: false,
      alwaysOnTop: true,
      focusable: true,
      skipTaskbar: true,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: false,
      },
    })

    if (isDev) {
      overlay.loadURL('http://localhost:5173/?overlay=1')
    } else {
      overlay.loadFile(path.join(__dirname, '../../renderer/dist/index.html'), {
        query: { overlay: '1' },
      })
    }

    return new Promise<{ x: number; y: number; width: number; height: number } | null>((resolve) => {
      ipcMain.once('area-selector:result', (_e, area) => {
        overlay.close()
        resolve(area)
      })
    })
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
