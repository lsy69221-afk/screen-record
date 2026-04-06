import * as path from 'path'
import * as fs from 'fs'
import { Worker } from 'worker_threads'
import { RenderJob } from '@screen-record/shared-types'
import { VideoInfo } from './worker'

export { VideoInfo }

export type ProgressCallback = (stage: 'compositing', currentFrame: number, totalFrames: number) => void

export async function compositeFrames(
  job: RenderJob,
  videoInfo: VideoInfo,
  framesDir: string,
  totalFrames: number,
  onProgress: ProgressCallback
): Promise<void> {
  return new Promise((resolve, reject) => {
    const workerPath = path.join(__dirname, 'worker.js')
    console.log('[compositor] Starting worker at:', workerPath)
    const worker = new Worker(workerPath, {
      workerData: { job, videoInfo, framesDir, totalFrames },
    })

    worker.on('message', (msg: { type: string; currentFrame?: number; totalFrames?: number; error?: string }) => {
      if (msg.type === 'progress' && msg.currentFrame !== undefined && msg.totalFrames !== undefined) {
        onProgress('compositing', msg.currentFrame, msg.totalFrames)
      } else if (msg.type === 'done') {
        resolve()
      } else if (msg.type === 'error') {
        reject(new Error(msg.error))
      }
    })

    worker.on('error', (err) => {
      console.error('[compositor] Worker error:', err)
      reject(err)
    })
    worker.on('exit', (code) => {
      if (code !== 0) {
        console.error('[compositor] Worker exited with code', code)
        reject(new Error(`Worker exited with code ${code}`))
      }
    })
  })
}
