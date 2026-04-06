import * as path from 'path'
import * as fs from 'fs'
import { RenderProgress } from '@screen-record/shared-types'
import ffmpeg from 'fluent-ffmpeg'

// 确保 Electron 环境下能找到 ffmpeg
const FFMPEG_CANDIDATES = [
  '/opt/homebrew/bin/ffmpeg',
  '/usr/local/bin/ffmpeg',
  '/usr/bin/ffmpeg',
]
for (const p of FFMPEG_CANDIDATES) {
  if (fs.existsSync(p)) {
    ffmpeg.setFfmpegPath(p)
    ffmpeg.setFfprobePath(p.replace('/ffmpeg', '/ffprobe'))
    console.log('[encoder] ffmpeg path set to:', p)
    break
  }
}

type ProgressCallback = (progress: RenderProgress) => void

async function hasAudioStream(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return resolve(false)
      resolve(metadata.streams.some(s => s.codec_type === 'audio'))
    })
  })
}

export async function buildFfmpegCommand(
  framesDir: string,
  fps: number,
  outputPath: string,
  onProgress: ProgressCallback,
  totalFrames: number,
  systemAudioPath?: string,
  micAudioPath?: string
): Promise<void> {
  const framePattern = path.join(framesDir, 'frame_%06d.png')

  const hasFrames = fs.readdirSync(framesDir).some(f => f.endsWith('.png'))
  if (!hasFrames) return

  const sysHasAudio = systemAudioPath ? await hasAudioStream(systemAudioPath) : false
  const hasMic = !!micAudioPath && fs.existsSync(micAudioPath)

  console.log('[encoder] systemAudioPath:', systemAudioPath)
  console.log('[encoder] micAudioPath:', micAudioPath)
  console.log('[encoder] sysHasAudio:', sysHasAudio, '| hasMic:', hasMic)

  return new Promise((resolve, reject) => {
    const cmd = ffmpeg()
    cmd.input(framePattern).inputOptions([`-framerate ${fps}`])

    if (sysHasAudio) cmd.input(systemAudioPath!)
    if (hasMic) cmd.input(micAudioPath!)

    const opts: string[] = [
      '-c:v', 'libx264',
      '-crf', '18',
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
    ]

    if (sysHasAudio && hasMic) {
      opts.push(
        '-filter_complex', '[1:a][2:a]amix=inputs=2:duration=first[aout]',
        '-map', '0:v',
        '-map', '[aout]',
        '-c:a', 'aac',
        '-shortest',
      )
    } else if (sysHasAudio || hasMic) {
      opts.push(
        '-map', '0:v',
        '-map', '1:a',
        '-c:a', 'aac',
        '-shortest',
      )
    }

    opts.push('-movflags', '+faststart')

    cmd.outputOptions(opts)
      .output(outputPath)
      .on('start', (cmdLine) => {
        console.log('[encoder] ffmpeg command:', cmdLine)
      })
      .on('progress', (p) => {
        const frames = p.frames ?? 0
        onProgress({
          stage: 'encoding',
          currentFrame: frames,
          totalFrames,
          percentage: Math.min(99, Math.floor((frames / totalFrames) * 100)),
        })
      })
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
}
