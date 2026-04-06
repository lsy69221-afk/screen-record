import { RenderJob, RenderProgress } from '@screen-record/shared-types'
import ffmpeg from 'fluent-ffmpeg'
import * as path from 'path'
import * as fs from 'fs'
import sharp from 'sharp'

// 确保 Electron 环境下能找到 ffmpeg（macOS Homebrew 路径）
const FFMPEG_CANDIDATES = [
  '/opt/homebrew/bin/ffmpeg',
  '/usr/local/bin/ffmpeg',
  '/usr/bin/ffmpeg',
]
for (const p of FFMPEG_CANDIDATES) {
  if (fs.existsSync(p)) {
    ffmpeg.setFfmpegPath(p)
    ffmpeg.setFfprobePath(p.replace('/ffmpeg', '/ffprobe'))
    console.log('[renderer-engine] ffmpeg path set to:', p)
    break
  }
}

export type ProgressCallback = (progress: RenderProgress) => void

interface VideoInfo {
  width: number
  height: number
  fps: number
  duration: number
  totalFrames: number
}

export async function renderVideo(job: RenderJob, onProgress: ProgressCallback): Promise<void> {
  onProgress({ stage: 'compositing', currentFrame: 0, totalFrames: 0, percentage: 0 })

  const videoInfo = await getVideoInfo(job.inputVideo)
  const totalFrames = videoInfo.totalFrames
  const bg = job.background
  const padding = bg.padding
  const vidW = videoInfo.width
  const vidH = videoInfo.height
  const outW = vidW + padding * 2
  const outH = vidH + padding * 2

  const tmpDir = path.join(path.dirname(job.output), 'tmp_' + job.sessionId)
  fs.mkdirSync(tmpDir, { recursive: true })

  try {
    // 生成背景 PNG（一次性）
    const bgPath = path.join(tmpDir, 'bg.png')
    await makeBackgroundPng(outW, outH, bg, bgPath)

    // 生成圆角 mask PNG（一次性，可选）
    let maskPath: string | null = null
    if (bg.borderRadius > 0) {
      maskPath = path.join(tmpDir, 'mask.png')
      await makeRoundedMaskPng(vidW, vidH, bg.borderRadius, maskPath)
    }

    onProgress({ stage: 'encoding', currentFrame: 0, totalFrames, percentage: 10 })

    await runFfmpegPipeline(job, videoInfo, bgPath, maskPath, padding, totalFrames, onProgress)
    onProgress({ stage: 'done', currentFrame: totalFrames, totalFrames, percentage: 100 })
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function makeBackgroundPng(w: number, h: number, bg: RenderJob['background'], outPath: string): Promise<void> {
  let svg: string
  if (bg.type === 'solid') {
    svg = `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${bg.color ?? '#1a1a2e'}"/></svg>`
  } else {
    svg = `<svg width="${w}" height="${h}">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg.from ?? '#1a1a2e'}"/>
          <stop offset="100%" stop-color="${bg.to ?? '#16213e'}"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#g)"/>
    </svg>`
  }
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

async function makeRoundedMaskPng(w: number, h: number, radius: number, outPath: string): Promise<void> {
  const r = Math.min(radius, w / 2, h / 2)
  const svg = `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}" fill="white"/></svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

async function hasAudioStream(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return resolve(false)
      resolve(metadata.streams.some(s => s.codec_type === 'audio'))
    })
  })
}

async function runFfmpegPipeline(
  job: RenderJob,
  videoInfo: VideoInfo,
  bgPath: string,
  maskPath: string | null,
  padding: number,
  totalFrames: number,
  onProgress: ProgressCallback
): Promise<void> {
  const sysHasAudio = job.systemAudioPath ? await hasAudioStream(job.systemAudioPath) : false
  const hasMic = !!job.micAudioPath && fs.existsSync(job.micAudioPath)

  console.log('[encoder] sysHasAudio:', sysHasAudio, '| hasMic:', hasMic)

  return new Promise((resolve, reject) => {
    const cmd = ffmpeg()

    // 输入索引：
    // 0 = raw.mp4（视频 + 可能含系统音频）
    // 1 = bg.png（背景）
    // 2 = mask.png（可选，圆角）
    // 2或3 = mic.m4a（可选）
    cmd.input(job.inputVideo)
    cmd.input(bgPath).inputOptions(['-loop 1'])
    if (maskPath) cmd.input(maskPath).inputOptions(['-loop 1'])

    const micIdx = maskPath ? 3 : 2
    if (hasMic) cmd.input(job.micAudioPath!)

    // filter_complex 构建
    const filters: string[] = []

    // 视频：先做圆角（可选），再叠加到背景
    if (maskPath) {
      filters.push(`[0:v][2:v]alphamerge[masked]`)
      filters.push(`[1:v][masked]overlay=${padding}:${padding}[vout]`)
    } else {
      filters.push(`[1:v][0:v]overlay=${padding}:${padding}[vout]`)
    }

    // 音频：系统音频（0:a）+ 麦克风 混合
    let audioMap: string
    if (sysHasAudio && hasMic) {
      filters.push(`[0:a][${micIdx}:a]amix=inputs=2:duration=first[aout]`)
      audioMap = '[aout]'
    } else if (sysHasAudio) {
      audioMap = '0:a'
    } else if (hasMic) {
      audioMap = `${micIdx}:a`
    } else {
      audioMap = ''
    }

    const filterComplex = filters.join(';')
    console.log('[encoder] filter_complex:', filterComplex)

    const outputOpts: string[] = [
      '-map', '[vout]',
      '-c:v', 'h264_videotoolbox',
      '-b:v', '8000k',
      '-r', String(videoInfo.fps),
      '-movflags', '+faststart',
      '-shortest',
    ]

    if (audioMap) {
      outputOpts.push('-map', audioMap, '-c:a', 'aac')
    }

    cmd.complexFilter(filterComplex)
      .outputOptions(outputOpts)
      .output(job.output)
      .on('start', (cmdLine) => console.log('[encoder] ffmpeg command:', cmdLine))
      .on('progress', (p) => {
        const frames = p.frames ?? 0
        onProgress({
          stage: 'encoding',
          currentFrame: frames,
          totalFrames,
          percentage: Math.min(99, 10 + Math.floor((frames / totalFrames) * 89)),
        })
      })
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
}

async function getVideoInfo(videoPath: string): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(err)
      const stream = metadata.streams.find(s => s.codec_type === 'video')
      if (!stream) return reject(new Error('No video stream found'))
      const nbFrames = stream.nb_frames ? parseInt(stream.nb_frames) : 0
      const [fpsNum, fpsDen] = (stream.avg_frame_rate ?? '60/1').split('/').map(Number)
      const fps = fpsDen > 0 ? fpsNum / fpsDen : 60
      const duration = metadata.format.duration ?? 0
      const totalFrames = nbFrames > 0 ? nbFrames : Math.ceil(duration * fps)
      resolve({ width: stream.width ?? 1920, height: stream.height ?? 1080, fps, duration, totalFrames })
    })
  })
}

export { buildFfmpegCommand } from './encoder'
