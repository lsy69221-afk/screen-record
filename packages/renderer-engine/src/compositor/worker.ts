import * as path from 'path'
import * as fs from 'fs'
import { workerData, parentPort } from 'worker_threads'
import sharp from 'sharp'
import ffmpeg from 'fluent-ffmpeg'
import { RenderJob, BackgroundConfig, MouseEvent, CursorClickEffect } from '@screen-record/shared-types'
import { interpolateViewport } from '@screen-record/effects'

export interface VideoInfo {
  width: number
  height: number
  fps: number
  duration: number
  totalFrames: number
}

interface WorkerData {
  job: RenderJob
  videoInfo: VideoInfo
  framesDir: string
  totalFrames: number
}

const { job, videoInfo, framesDir, totalFrames } = workerData as WorkerData

async function run() {
  const rawFramesDir = path.join(framesDir, 'raw')
  fs.mkdirSync(rawFramesDir, { recursive: true })

  await extractFrames(job.inputVideo, rawFramesDir)

  const bg = job.background
  const padding = bg.padding
  const outW = videoInfo.width + 2 * padding
  const outH = videoInfo.height + 2 * padding
  const destW = videoInfo.width
  const destH = videoInfo.height

  const moveEvents = job.events.filter(e => e.type === 'move' || e.type === 'click')
  const clickEffects = job.effects.filter(e => e.type === 'cursor_click') as CursorClickEffect[]

  const backgroundBuf = makeBackground(outW, outH, bg)

  for (let i = 0; i < totalFrames; i++) {
    const frameNum = String(i + 1).padStart(6, '0')
    const rawPath = path.join(rawFramesDir, `frame_${frameNum}.png`)
    if (!fs.existsSync(rawPath)) continue

    const timeMs = (i / videoInfo.fps) * 1000
    const viewport = interpolateViewport(job.timeline, job.effects, timeMs, videoInfo.width, videoInfo.height)

    const cropW = Math.round(videoInfo.width / viewport.scale)
    const cropH = Math.round(videoInfo.height / viewport.scale)
    const cropX = Math.max(0, Math.min(Math.round(viewport.x - cropW / 2), videoInfo.width - cropW))
    const cropY = Math.max(0, Math.min(Math.round(viewport.y - cropH / 2), videoInfo.height - cropH))

    // 裁剪 + 缩放视频帧到内容区尺寸
    const videoFrameBuf = await sharp(rawPath)
      .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
      .resize(destW, destH)
      .png()
      .toBuffer()

    // 构建合成层
    const layers: sharp.OverlayOptions[] = []

    // 视频帧（带圆角 mask）
    const roundedFrame = bg.borderRadius > 0
      ? await applyRoundedCorners(videoFrameBuf, destW, destH, bg.borderRadius)
      : videoFrameBuf

    const videoLayer: sharp.OverlayOptions = {
      input: roundedFrame,
      left: padding,
      top: padding,
    }

    // shadow 用一个模糊的黑色矩形在视频帧下方
    if (bg.shadow) {
      const shadowSvg = `<svg width="${outW}" height="${outH}">
        <rect x="${padding}" y="${padding + 4}" width="${destW}" height="${destH}"
          rx="${bg.borderRadius}" ry="${bg.borderRadius}"
          fill="rgba(0,0,0,0.4)" filter="url(#blur)"/>
        <defs><filter id="blur"><feGaussianBlur stdDeviation="12"/></filter></defs>
      </svg>`
      layers.push({ input: Buffer.from(shadowSvg), top: 0, left: 0 })
    }

    layers.push(videoLayer)

    // cursor overlay
    // 鼠标坐标是全屏绝对坐标，需减去 captureArea offset 转为视频帧坐标系
    const areaOffsetX = job.captureArea?.x ?? 0
    const areaOffsetY = job.captureArea?.y ?? 0
    const cursorSvg = makeCursorSvg(timeMs, moveEvents, clickEffects,
      cropX, cropY, cropW, cropH, padding, destW, destH, outW, outH,
      areaOffsetX, areaOffsetY)
    if (cursorSvg) {
      layers.push({ input: Buffer.from(cursorSvg), top: 0, left: 0 })
    }

    const outPath = path.join(framesDir, `frame_${frameNum}.png`)
    await sharp(backgroundBuf)
      .composite(layers)
      .png()
      .toFile(outPath)

    parentPort?.postMessage({ type: 'progress', currentFrame: i + 1, totalFrames })
  }

  fs.rmSync(rawFramesDir, { recursive: true, force: true })
  parentPort?.postMessage({ type: 'done' })
}

function extractFrames(inputVideo: string, rawFramesDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(inputVideo)
      .output(path.join(rawFramesDir, 'frame_%06d.png'))
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })
}

function makeBackground(w: number, h: number, bg: BackgroundConfig): Buffer {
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
  return Buffer.from(svg)
}

async function applyRoundedCorners(input: Buffer, w: number, h: number, radius: number): Promise<Buffer> {
  const r = Math.min(radius, w / 2, h / 2)
  const mask = `<svg width="${w}" height="${h}">
    <rect width="${w}" height="${h}" rx="${r}" ry="${r}" fill="white"/>
  </svg>`
  return sharp(input)
    .composite([{ input: Buffer.from(mask), blend: 'dest-in' }])
    .png()
    .toBuffer()
}

function makeCursorSvg(
  timeMs: number,
  moveEvents: MouseEvent[],
  clickEffects: CursorClickEffect[],
  cropX: number, cropY: number, cropW: number, cropH: number,
  padding: number, destW: number, destH: number,
  outW: number, outH: number,
  areaOffsetX: number, areaOffsetY: number
): string | null {
  let nearest: MouseEvent | null = null
  let minDiff = Infinity
  for (const e of moveEvents) {
    const diff = Math.abs(e.time - timeMs)
    if (diff < minDiff) { minDiff = diff; nearest = e }
  }
  if (!nearest || minDiff > 200) return null

  // 鼠标坐标减去选区偏移，转为视频帧坐标系
  const frameX = nearest.x - areaOffsetX
  const frameY = nearest.y - areaOffsetY

  const relX = (frameX - cropX) / cropW
  const relY = (frameY - cropY) / cropH
  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null

  const cx = padding + relX * destW
  const cy = padding + relY * destH

  let shapes = ''

  // 点击波纹
  const activeClicks = clickEffects.filter(e => timeMs >= e.time && timeMs <= e.time + e.duration)
  for (const effect of activeClicks) {
    const t = (timeMs - effect.time) / effect.duration
    const r = 8 * (1 + (effect.scale - 1) * t)
    const alpha = (1 - t).toFixed(2)
    shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="rgba(255,255,255,${alpha})" stroke-width="2"/>`
  }

  // 圆形光标
  shapes += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8" fill="rgba(255,255,255,0.9)" stroke="rgba(255,255,255,0.3)" stroke-width="2"/>`

  return `<svg width="${outW}" height="${outH}" xmlns="http://www.w3.org/2000/svg">${shapes}</svg>`
}

run().catch(err => {
  parentPort?.postMessage({ type: 'error', error: String(err) })
  process.exit(1)
})
