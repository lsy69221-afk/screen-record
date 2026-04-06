// ─── 录制配置 ───────────────────────────────────────────────

export interface RecordOptions {
  width: number
  height: number
  fps: number
  captureArea?: CaptureArea   // 不传则全屏
  outputDir: string           // session 输出目录
  hideCursor?: boolean        // 不录制鼠标
  captureSystemAudio?: boolean // 录制系统音频
  captureMic?: boolean        // 录制麦克风
}

export interface CaptureArea {
  x: number
  y: number
  width: number
  height: number
}

// ─── 鼠标事件 ───────────────────────────────────────────────

export type MouseEventType = 'move' | 'click' | 'scroll' | 'drag_start' | 'drag_end'
export type MouseButton = 'left' | 'right' | 'middle'

export interface MouseEvent {
  time: number              // 相对录制开始的毫秒数
  x: number                 // 逻辑坐标
  y: number
  type: MouseEventType
  button?: MouseButton
}

// ─── Session 元数据 ─────────────────────────────────────────

export interface SessionMeta {
  id: string
  startTime: number         // epoch ms
  endTime?: number
  width: number
  height: number
  fps: number
  rawVideoPath: string
  eventsPath: string
  micAudioPath?: string
  captureArea?: CaptureArea  // 区域录制时记录选区
}

// ─── Timeline ───────────────────────────────────────────────

export type TimelineAction = 'zoom_in' | 'zoom_out' | 'pan' | 'idle' | 'reset'

export interface Viewport {
  x: number                 // 视口中心 X（原始坐标）
  y: number                 // 视口中心 Y
  scale: number             // 缩放倍数（1.0 = 原始）
}

export interface TimelineSegment {
  id: string
  startTime: number
  endTime: number
  action: TimelineAction
  viewport: Viewport
  easing: 'ease_in_out' | 'linear' | 'spring'
  trigger?: {
    eventIndex: number
    type: MouseEventType
  }
}

// ─── Effects ────────────────────────────────────────────────

export type EffectType = 'zoom' | 'cursor_click' | 'background'

export interface ZoomEffect {
  type: 'zoom'
  startTime: number
  endTime: number
  fromViewport: Viewport
  toViewport: Viewport
  easing: 'ease_in_out' | 'spring'
}

export interface CursorClickEffect {
  type: 'cursor_click'
  time: number
  x: number
  y: number
  scale: number             // 默认 1.5
  duration: number          // ms，默认 300
}

export interface BackgroundConfig {
  type: 'solid' | 'gradient'
  color?: string            // solid 时使用
  from?: string             // gradient 起始色
  to?: string               // gradient 结束色
  padding: number           // 视频四周留白 px
  borderRadius: number      // 视频圆角 px
  shadow: boolean
}

export type Effect = ZoomEffect | CursorClickEffect

// ─── 渲染 ────────────────────────────────────────────────────

export interface RenderJob {
  sessionId: string
  inputVideo: string
  events: MouseEvent[]
  timeline: TimelineSegment[]
  effects: Effect[]
  background: BackgroundConfig
  output: string
  captureArea?: CaptureArea  // 区域录制偏移，用于 cursor 坐标变换
  systemAudioPath?: string   // raw.mp4（含系统音频轨道）
  micAudioPath?: string      // mic.m4a
}

export interface RenderProgress {
  stage: 'compositing' | 'encoding' | 'done' | 'error'
  currentFrame: number
  totalFrames: number
  percentage: number
  estimatedSeconds?: number
  error?: string
}

// ─── IPC 通道名 ──────────────────────────────────────────────

export const IPC = {
  // 录制
  RECORD_START: 'record:start',
  RECORD_STOP: 'record:stop',
  RECORD_STATUS: 'record:status',

  // 处理
  TIMELINE_BUILD: 'timeline:build',
  EFFECTS_BUILD: 'effects:build',

  // 渲染
  RENDER_START: 'render:start',
  RENDER_PROGRESS: 'render:progress',
  RENDER_DONE: 'render:done',

  // Session
  SESSION_LIST: 'session:list',
  SESSION_GET: 'session:get',
} as const
