import { spawn, ChildProcess } from 'child_process'
import * as path from 'path'
import * as fs from 'fs'
import { randomUUID } from 'crypto'
import { RecordOptions, SessionMeta } from '@screen-record/shared-types'

const PROJECT_ROOT = path.join(__dirname, '../../../../..')
const OUTPUT_BASE = path.join(PROJECT_ROOT, 'output', 'sessions')
const SWIFT_CLI = path.join(PROJECT_ROOT, 'native', 'recorder')

interface ExtendedRecordOptions extends RecordOptions {
  captureSystemAudio?: boolean
  captureMic?: boolean
}

interface ExtendedSessionMeta extends SessionMeta {
  micAudioPath?: string
}

export class RecorderService {
  private process: ChildProcess | null = null
  private sessionMeta: ExtendedSessionMeta | null = null
  private isRecording = false
  private isStopping = false

  async start(options: ExtendedRecordOptions): Promise<void> {
    if (this.isRecording) throw new Error('Already recording')

    const sessionId = randomUUID()
    const sessionDir = path.join(OUTPUT_BASE, sessionId)
    fs.mkdirSync(sessionDir, { recursive: true })

    const rawVideoPath = path.join(sessionDir, 'raw.mp4')
    const eventsPath = path.join(sessionDir, 'events.json')
    const metaPath = path.join(sessionDir, 'meta.json')

    this.sessionMeta = {
      id: sessionId,
      startTime: Date.now(),
      width: options.width,
      height: options.height,
      fps: options.fps,
      rawVideoPath,
      eventsPath,
      captureArea: options.captureArea,
      micAudioPath: options.captureMic ? path.join(sessionDir, 'mic.m4a') : undefined,
    }

    fs.writeFileSync(metaPath, JSON.stringify(this.sessionMeta, null, 2))

    const args = [
      '--output', rawVideoPath,
      '--events', eventsPath,
      '--fps', String(options.fps),
      '--width', String(options.width),
      '--height', String(options.height),
    ]

    if (options.captureArea) {
      const { x, y, width, height } = options.captureArea
      args.push('--area', `${x},${y},${width},${height}`)
    }

    if (options.hideCursor) {
      args.push('--hide-cursor')
    }

    if (options.captureSystemAudio) {
      args.push('--audio-system')
    }

    if (options.captureMic) {
      args.push('--audio-mic')
      args.push('--mic-output', this.sessionMeta.micAudioPath!)
    }

    console.log('[RecorderService] Spawning Swift CLI with args:', args.join(' '))
    this.process = spawn(SWIFT_CLI, args)

    this.process.stderr?.on('data', (d: Buffer) => console.error('[Swift stderr]', d.toString().trim()))
    this.process.stdout?.on('data', (d: Buffer) => console.log('[Swift]', d.toString().trim()))

    // 等待 Swift 启动：优先等 "Recording started"，500ms 后无论如何认为已就绪
    // （SCShareableContent 权限弹窗期间不会有任何输出）
    await new Promise<void>((resolve, reject) => {
      let resolved = false

      const done = () => {
        if (resolved) return
        resolved = true
        this.isRecording = true
        resolve()
      }

      // 500ms 后认为启动成功
      const timer = setTimeout(done, 500)

      this.process!.stdout?.on('data', (d: Buffer) => {
        if (d.toString().includes('Recording started')) {
          clearTimeout(timer)
          done()
        }
      })

      // 500ms 内退出才算启动失败
      this.process!.once('exit', (code) => {
        if (!resolved) {
          clearTimeout(timer)
          resolved = true
          this.process = null
          this.sessionMeta = null
          reject(new Error(`Swift CLI exited with code ${code} before recording started`))
        }
      })
    })
  }

  async stop(): Promise<{ sessionId: string; videoPath: string; eventsPath: string }> {
    if (!this.isRecording || !this.process || !this.sessionMeta) {
      throw new Error('Not recording')
    }
    if (this.isStopping) throw new Error('Already stopping')
    this.isStopping = true

    const meta = this.sessionMeta

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        console.error('[RecorderService] Swift CLI did not exit in 15s, force killing')
        this.process?.kill('SIGKILL')
        this.isRecording = false
        this.isStopping = false
        this.process = null
        reject(new Error('Swift CLI stop timeout'))
      }, 15_000)

      this.process!.once('exit', () => {
        clearTimeout(timer)
        meta.endTime = Date.now()

        const metaPath = path.join(OUTPUT_BASE, meta.id, 'meta.json')
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))

        this.isRecording = false
        this.isStopping = false
        this.process = null

        resolve({
          sessionId: meta.id,
          videoPath: meta.rawVideoPath,
          eventsPath: meta.eventsPath,
        })
      })

      this.process!.kill('SIGTERM')
    })
  }

  getStatus() {
    return {
      isRecording: this.isRecording,
      sessionId: this.sessionMeta?.id ?? null,
      startTime: this.sessionMeta?.startTime ?? null,
    }
  }
}
