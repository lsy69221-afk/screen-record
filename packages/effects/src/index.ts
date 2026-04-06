import {
  MouseEvent,
  TimelineSegment,
  Effect,
  ZoomEffect,
  CursorClickEffect,
  Viewport,
} from '@screen-record/shared-types'

export interface EffectsConfig {
  cursorClickScale: number    // 默认 1.5
  cursorClickDuration: number // 默认 300ms
}

const DEFAULT_CONFIG: EffectsConfig = {
  cursorClickScale: 1.5,
  cursorClickDuration: 300,
}

export function buildEffects(
  timeline: TimelineSegment[],
  events: MouseEvent[],
  config: Partial<EffectsConfig> = {}
): Effect[] {
  const cfg = { ...DEFAULT_CONFIG, ...config }
  const effects: Effect[] = []

  // 从 timeline 生成 zoom effects
  for (let i = 0; i < timeline.length; i++) {
    const seg = timeline[i]
    if (seg.action !== 'zoom_in' && seg.action !== 'zoom_out') continue

    const prevSeg = timeline[i - 1]
    const fromViewport: Viewport = prevSeg?.viewport ?? {
      x: 0, y: 0, scale: 1.0,
    }

    const zoomEffect: ZoomEffect = {
      type: 'zoom',
      startTime: seg.startTime,
      endTime: seg.endTime,
      fromViewport,
      toViewport: seg.viewport,
      easing: seg.easing as 'ease_in_out' | 'spring',
    }
    effects.push(zoomEffect)
  }

  // 从鼠标事件生成 cursor click effects
  const clickEvents = events.filter(e => e.type === 'click')
  for (const click of clickEvents) {
    const cursorEffect: CursorClickEffect = {
      type: 'cursor_click',
      time: click.time,
      x: click.x,
      y: click.y,
      scale: cfg.cursorClickScale,
      duration: cfg.cursorClickDuration,
    }
    effects.push(cursorEffect)
  }

  // 按时间排序
  effects.sort((a, b) => {
    const ta = 'startTime' in a ? a.startTime : a.time
    const tb = 'startTime' in b ? b.startTime : b.time
    return ta - tb
  })

  return effects
}

// 缓动函数
export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
}

export function spring(t: number): number {
  const c4 = (2 * Math.PI) / 3
  if (t === 0) return 0
  if (t === 1) return 1
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1
}

// 给定时间点，计算当前 viewport
export function interpolateViewport(
  timeline: TimelineSegment[],
  effects: Effect[],
  timeMs: number,
  videoWidth: number,
  videoHeight: number
): Viewport {
  const defaultViewport: Viewport = {
    x: videoWidth / 2,
    y: videoHeight / 2,
    scale: 1.0,
  }

  // 找到当前时间所在的 zoom effect
  const activeZoom = effects.find(
    e => e.type === 'zoom' && e.startTime <= timeMs && e.endTime >= timeMs
  ) as ZoomEffect | undefined

  if (activeZoom) {
    const t = (timeMs - activeZoom.startTime) / (activeZoom.endTime - activeZoom.startTime)
    const easedT = activeZoom.easing === 'spring' ? spring(t) : easeInOut(t)
    return {
      x: lerp(activeZoom.fromViewport.x, activeZoom.toViewport.x, easedT),
      y: lerp(activeZoom.fromViewport.y, activeZoom.toViewport.y, easedT),
      scale: lerp(activeZoom.fromViewport.scale, activeZoom.toViewport.scale, easedT),
    }
  }

  // 找最近的静止 viewport（上一个 zoom effect 的结束状态）
  const pastZooms = effects.filter(
    e => e.type === 'zoom' && e.endTime <= timeMs
  ) as ZoomEffect[]

  if (pastZooms.length > 0) {
    return pastZooms[pastZooms.length - 1].toViewport
  }

  return defaultViewport
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}
