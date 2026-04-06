import { MouseEvent, TimelineSegment, Viewport } from '@screen-record/shared-types'
import { randomUUID } from 'crypto'

interface TimelineConfig {
  // 防抖参数
  moveDebounceMs: number        // 默认 100
  clickDebounceMs: number       // 默认 50
  dwellRadiusPx: number         // 停留检测半径，默认 20
  dwellDurationMs: number       // 停留判定时长，默认 300
  // 缩放参数
  zoomScale: number             // 默认 2.0
  zoomDurationMs: number        // zoom 动画时长，默认 600
  minZoomIntervalMs: number     // 两次 zoom 最小间隔，默认 500
  // idle 参数
  idleThresholdMs: number       // 无操作多久触发 idle，默认 3000
  // 视频信息
  videoWidth: number
  videoHeight: number
  totalDurationMs: number
}

const DEFAULT_CONFIG: TimelineConfig = {
  moveDebounceMs: 100,
  clickDebounceMs: 50,
  dwellRadiusPx: 20,
  dwellDurationMs: 300,
  zoomScale: 2.0,
  zoomDurationMs: 600,
  minZoomIntervalMs: 500,
  idleThresholdMs: 3000,
  videoWidth: 1920,
  videoHeight: 1080,
  totalDurationMs: 0,
}

export function buildTimeline(
  events: MouseEvent[],
  config: Partial<TimelineConfig> = {}
): TimelineSegment[] {
  const cfg = { ...DEFAULT_CONFIG, ...config }
  if (events.length === 0) return []

  const cleaned = cleanEvents(events, cfg)
  const dwellPoints = detectDwellPoints(cleaned, cfg)
  const segments = buildSegments(cleaned, dwellPoints, cfg)

  return segments
}

// ─── 阶段1：事件清洗 ────────────────────────────────────────

function cleanEvents(events: MouseEvent[], cfg: TimelineConfig): MouseEvent[] {
  const result: MouseEvent[] = []

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]

    if (ev.type === 'move') {
      // 100ms 内的 move 只保留最后一个
      let j = i
      while (j + 1 < events.length && events[j + 1].type === 'move' && events[j + 1].time - ev.time < cfg.moveDebounceMs) {
        j++
      }
      result.push(events[j])
      i = j
      continue
    }

    if (ev.type === 'click') {
      // 50ms 内连续 click 只保留最后一个
      let j = i
      while (j + 1 < events.length && events[j + 1].type === 'click' && events[j + 1].time - ev.time < cfg.clickDebounceMs) {
        j++
      }
      result.push(events[j])
      i = j
      continue
    }

    result.push(ev)
  }

  return result
}

// ─── 阶段2：停留点检测 ──────────────────────────────────────

interface DwellPoint {
  time: number
  x: number
  y: number
  eventIndex: number
}

function detectDwellPoints(events: MouseEvent[], cfg: TimelineConfig): DwellPoint[] {
  const dwells: DwellPoint[] = []

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]
    if (ev.type !== 'move' && ev.type !== 'click') continue

    // 检查后续事件是否在 dwellRadius 内停留了足够长时间
    let j = i + 1
    while (j < events.length) {
      const next = events[j]
      const dist = Math.sqrt((next.x - ev.x) ** 2 + (next.y - ev.y) ** 2)
      if (dist > cfg.dwellRadiusPx) break
      if (next.time - ev.time >= cfg.dwellDurationMs) {
        dwells.push({ time: ev.time, x: ev.x, y: ev.y, eventIndex: i })
        break
      }
      j++
    }
  }

  return dwells
}

// ─── 阶段3：生成 Timeline Segments ─────────────────────────

function buildSegments(
  events: MouseEvent[],
  dwells: DwellPoint[],
  cfg: TimelineConfig
): TimelineSegment[] {
  const segments: TimelineSegment[] = []
  const totalDuration = cfg.totalDurationMs || (events[events.length - 1]?.time ?? 0) + 2000

  // 从 click 事件提取 zoom 动作
  const clickEvents = events.filter(e => e.type === 'click')
  const zoomTimes: { time: number; x: number; y: number; eventIndex: number }[] = []

  for (const click of clickEvents) {
    const idx = events.indexOf(click)
    // 检查是否在停留点附近（或直接用 click 位置）
    const dwell = dwells.find(d => Math.abs(d.time - click.time) < 200)
    zoomTimes.push({
      time: click.time,
      x: dwell?.x ?? click.x,
      y: dwell?.y ?? click.y,
      eventIndex: idx,
    })
  }

  // 合并过近的 zoom（间距 < minZoomIntervalMs）
  const mergedZooms = mergeClozeZooms(zoomTimes, cfg.minZoomIntervalMs)

  const defaultViewport: Viewport = {
    x: cfg.videoWidth / 2,
    y: cfg.videoHeight / 2,
    scale: 1.0,
  }

  let currentTime = 0

  for (let i = 0; i < mergedZooms.length; i++) {
    const zoom = mergedZooms[i]
    const nextZoom = mergedZooms[i + 1]

    // zoom 之前的 idle/pan 段
    if (zoom.time > currentTime + 100) {
      segments.push({
        id: randomUUID(),
        startTime: currentTime,
        endTime: zoom.time,
        action: 'idle',
        viewport: defaultViewport,
        easing: 'linear',
      })
    }

    // zoom_in 段
    const zoomEndTime = zoom.time + cfg.zoomDurationMs
    segments.push({
      id: randomUUID(),
      startTime: zoom.time,
      endTime: zoomEndTime,
      action: 'zoom_in',
      viewport: {
        x: zoom.x,
        y: zoom.y,
        scale: cfg.zoomScale,
      },
      easing: 'ease_in_out',
      trigger: { eventIndex: zoom.eventIndex, type: 'click' },
    })

    currentTime = zoomEndTime

    // 如果距离下一个 zoom > idleThreshold，插入 zoom_out
    const nextTime = nextZoom?.time ?? totalDuration
    if (nextTime - currentTime > cfg.idleThresholdMs) {
      const zoomOutEnd = currentTime + cfg.zoomDurationMs
      segments.push({
        id: randomUUID(),
        startTime: currentTime,
        endTime: zoomOutEnd,
        action: 'zoom_out',
        viewport: defaultViewport,
        easing: 'ease_in_out',
      })
      currentTime = zoomOutEnd
    }
  }

  // 结尾的 idle 段
  if (currentTime < totalDuration) {
    segments.push({
      id: randomUUID(),
      startTime: currentTime,
      endTime: totalDuration,
      action: 'idle',
      viewport: defaultViewport,
      easing: 'linear',
    })
  }

  return segments
}

function mergeClozeZooms(
  zooms: { time: number; x: number; y: number; eventIndex: number }[],
  minIntervalMs: number
): typeof zooms {
  if (zooms.length === 0) return []
  const result = [zooms[0]]

  for (let i = 1; i < zooms.length; i++) {
    const prev = result[result.length - 1]
    if (zooms[i].time - prev.time < minIntervalMs) {
      // 合并：取最后一个
      result[result.length - 1] = zooms[i]
    } else {
      result.push(zooms[i])
    }
  }

  return result
}
