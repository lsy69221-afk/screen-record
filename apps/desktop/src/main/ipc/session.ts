import { IpcMain } from 'electron'
import { IPC } from '@screen-record/shared-types'
import { SessionManager } from '../session/SessionManager'

const sessions = new SessionManager()

export function registerSessionHandlers(ipcMain: IpcMain) {
  ipcMain.handle(IPC.SESSION_LIST, () => sessions.list())
  ipcMain.handle(IPC.SESSION_GET, (_event, id: string) => sessions.get(id))
}
