import { IpcMain, BrowserWindow, shell } from 'electron'
import * as path from 'path'
import * as fs from 'fs'
import { IPC, BackgroundConfig, MouseEvent } from '@screen-record/shared-types'
import { buildTimeline } from '@screen-record/timeline'
import { buildEffects } from '@screen-record/effects'
import { renderVideo } from '@screen-record/renderer-engine'
import { SessionManager } from '../session/SessionManager'

const sessions = new SessionManager()
const OUTPUT_BASE = path.join(__dirname, '../../../../../output')

interface RenderStartParams {
  sessionId: string
  background: BackgroundConfig
}

export function registerRenderHandlers(ipcMain: IpcMain, win: BrowserWindow) {
  ipcMain.handle(IPC.RENDER_START, async (_event, params: RenderStartParams) => {
    const { sessionId, background } = params

    const session = sessions.get(sessionId)
    if (!session) return { ok: false, error: 'Session not found' }

    let events: MouseEvent[] = []
    try {
      events = JSON.parse(fs.readFileSync(session.eventsPath, 'utf-8'))
    } catch {
      // events.json 不存在或为空时用空数组（录制时可能没有鼠标事件）
    }

    const durationMs = session.endTime
      ? session.endTime - session.startTime
      : 0

    const timeline = buildTimeline(events, {
      videoWidth: session.width,
      videoHeight: session.height,
      totalDurationMs: durationMs,
    })

    const effects = buildEffects(timeline, events)

    const outputPath = path.join(OUTPUT_BASE, 'final', `${sessionId}.mp4`)
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })

    const job = {
      sessionId,
      inputVideo: session.rawVideoPath,
      events,
      timeline,
      effects,
      background,
      output: outputPath,
      captureArea: session.captureArea,
      systemAudioPath: session.rawVideoPath,
      micAudioPath: session.micAudioPath,
    }

    try {
      console.log('[render] Starting renderVideo for session:', sessionId)
      console.log('[render] inputVideo:', session.rawVideoPath)
      await renderVideo(job, (progress) => {
        console.log('[render] progress:', JSON.stringify(progress))
        win.webContents.send(IPC.RENDER_PROGRESS, progress)
      })
      win.webContents.send(IPC.RENDER_DONE, { output: outputPath })
      return { ok: true, output: outputPath }
    } catch (err) {
      console.error('[render] Error:', err)
      win.webContents.send(IPC.RENDER_PROGRESS, {
        stage: 'error',
        currentFrame: 0,
        totalFrames: 0,
        percentage: 0,
        error: String(err),
      })
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle('shell:revealInFinder', (_e, filePath: string) => {
    shell.showItemInFolder(filePath)
  })
}
