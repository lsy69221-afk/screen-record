# AutoDemo

基于操作行为驱动的视频自动生成工具，将录屏+鼠标轨迹自动转化为带镜头动画的演示视频。

---

## 项目结构

```
screen-record/
├── apps/
│   ├── desktop/              # Electron 主进程（IPC / Services / Session 管理）
│   └── renderer/             # React UI（Vite + Tailwind）
├── packages/
│   ├── shared-types/         # 全套类型定义（所有包共享）
│   ├── timeline/             # Timeline Engine：鼠标事件 → 镜头动作
│   ├── effects/              # Effects Engine：Timeline → 动画参数 + 缓动
│   ├── renderer-engine/      # 渲染引擎：Canvas 合成 + FFmpeg 编码
│   └── recorder/             # Swift CLI（ScreenCaptureKit + CGEventTap）
├── native/                   # Swift 编译产物（recorder 二进制）
├── output/
│   ├── sessions/             # 每次录制的原始文件（raw.mp4 + events.json）
│   ├── final/                # 导出的最终视频
│   └── frames/               # 渲染临时帧（自动清理）
└── package.json              # pnpm workspace 根配置
```

---

## 环境要求

| 依赖 | 版本 | 用途 |
|------|------|------|
| Node.js | >= 18 | 运行时 |
| pnpm | >= 9 | 包管理 |
| Xcode | >= 15 | 编译 Swift Recorder |
| FFmpeg | 任意 | 视频编码（需在 PATH 中） |
| macOS | >= 13 (Ventura) | ScreenCaptureKit 要求 |

安装 FFmpeg（如未安装）：

```bash
brew install ffmpeg
```

---

## 快速开始

### 1. 安装依赖

```bash
# 先编译共享包（首次或修改类型后执行）
pnpm --filter shared-types build
pnpm --filter timeline build
pnpm --filter effects build
pnpm --filter renderer-engine build

# 启动 Electron 开发模式（自动启动 Vite + 主进程编译 + Electron 窗口）
pnpm dev
```

> `pnpm dev` 会同时启动三个进程：
> 1. `tsc --watch` 监听主进程 TypeScript 变化
> 2. Vite 开发服务器（http://localhost:5173）
> 3. 等待 Vite 就绪后自动打开 Electron 窗口

### 2. 编译 Swift Recorder

```bash
pnpm build:swift
# 编译完成后，手动将产物复制到 native/
cp packages/recorder/.build/release/Recorder native/recorder
chmod +x native/recorder
```

> **首次运行需要授权**：macOS 会要求「屏幕录制」和「辅助功能」权限，在系统设置中允许即可。

### 3. 启动开发模式

```bash
# 方式一：完整 Electron 模式（需先完成第 2 步）
pnpm dev

# 方式二：仅前端预览（UI 调试用，无录制能力）
cd apps/renderer && pnpm dev
# 浏览器打开 http://localhost:5173
```

### 4. 构建生产版本

```bash
pnpm build
# 产物在 apps/desktop/dist/
```

---

## 开发命令

```bash
# 构建所有 TypeScript 包
pnpm build

# 仅构建某个包
pnpm --filter shared-types build
pnpm --filter timeline build
pnpm --filter effects build
pnpm --filter renderer-engine build
pnpm --filter desktop build:main

# 类型检查（全部包）
pnpm typecheck

# 重新编译 Swift CLI
pnpm build:swift
```

---

## 数据流

```
录制阶段
  Swift CLI (ScreenCaptureKit) ──→ output/sessions/{id}/raw.mp4
  Swift CLI (CGEventTap)       ──→ output/sessions/{id}/events.json
  共享 epoch 时间戳确保同步

处理阶段
  events.json → [Timeline Engine] → timeline.json
                  ↓ 防抖规则：move 合并 / click 去重 / 停留点检测
  timeline.json → [Effects Engine] → effects.json
                   ↓ 生成 zoom 插值参数 + cursor click 动画

渲染阶段
  raw.mp4 + effects.json → [Canvas Compositor] → output/frames/
  output/frames/ + audio  → [FFmpeg Encoder]   → output/final/{id}.mp4
  临时帧目录自动清理
```

---

## 架构说明

### 为什么用 Swift CLI 而不是直接 N-API？

ScreenCaptureKit 是 macOS 原生框架，只能用 Swift/ObjC 调用。Electron 主进程通过 `child_process.spawn` 启动 Swift CLI，发送 `SIGTERM` 触发优雅退出并写入 events.json。

### 为什么不用 FFmpeg zoompan filter？

`zoompan` filter 是纯 CPU 逐帧处理，60fps 1080p 视频渲染需要数分钟，体验不可接受。当前方案是 **Canvas 逐帧合成** + **FFmpeg 只负责最终编码**，Canvas 阶段可利用 GPU 加速并精确控制每帧动画。

### Timeline 防抖设计

| 规则 | 参数 | 目的 |
|------|------|------|
| move 合并 | 100ms 窗口 | 去除鼠标抖动 |
| click 去重 | 50ms 窗口 | 去除误触 |
| 停留点检测 | 半径 20px，持续 300ms | 识别用户注视位置 |
| zoom 合并 | 间距 < 500ms | 防止连续点击导致动画抖动 |
| 自动 zoom_out | idle > 3s | 长时间无操作后回归全局视角 |

---

## Phase 1 完成状态

| 模块 | 状态 | 说明 |
|------|------|------|
| 项目框架（Monorepo） | ✅ 完成 | pnpm workspace，7 个包 |
| 类型系统（shared-types） | ✅ 完成 | 全套接口定义 |
| Timeline Engine | ✅ 完成 | 含防抖 + 停留点 + zoom 规划 |
| Effects Engine | ✅ 完成 | zoom 插值 + cursor click + 缓动函数 |
| Electron 主进程 | ✅ 完成 | IPC 路由 + RecorderService + SessionManager |
| React UI 框架 | ✅ 完成 | 4 页面 + Zustand 状态管理 |
| Swift Recorder CLI | ✅ 完成（代码） | 待编译验证 |
| 渲染引擎框架 | ✅ 完成（框架） | Canvas 合成为占位，待实现 |

---

## 剩余工作（Phase 1 收尾）

### 🔴 必须完成（核心功能）

**1. Canvas 逐帧合成器**（`packages/renderer-engine/src/compositor/`）

当前 `compositor/` 目录为空，需实现：
- 用 `fluent-ffmpeg` 逐帧解码 raw.mp4 到 Buffer
- 用 `canvas`（npm 包）绘制每帧：裁剪 + 缩放（zoom）+ 平移（pan）
- 叠加 cursor 动画（点击波纹、放大效果）
- 输出 PNG 序列到 `output/frames/`

关键依赖需安装：
```bash
cd packages/renderer-engine && pnpm add canvas
```

**2. Swift CLI 编译验证**

```bash
pnpm build:swift
cp packages/recorder/.build/release/Recorder native/recorder
```

需验证：
- ScreenCaptureKit 能否正常采集到画面
- CGEventTap 鼠标事件时间戳与视频帧是否对齐
- SIGTERM 后 events.json 是否完整写入

**3. 编辑页导出流程串联**（`apps/renderer/src/pages/EditorPage.tsx`）

当前「导出视频」按钮是空占位，需实现：
- 读取 session 的 events.json
- 调用 Timeline Engine → Effects Engine 生成参数
- 通过 IPC 调用 `render:start`
- 跳转到 ExportingPage 显示进度

### 🟡 体验优化（可选但建议 Phase 1 做）

**4. 视频预览播放器**（`apps/renderer/src/pages/EditorPage.tsx`）
- 用 `<video>` 标签加载 raw.mp4
- 播放/暂停/进度条

**5. 录制区域选择**
- 在录制开始前，用透明遮罩层让用户拖拽框选区域
- 传入 `captureArea` 参数给 Swift CLI

**6. 背景效果配置 UI**
- 颜色选择器（纯色 / 渐变）
- 圆角 / 留白滑块

### 🟢 Phase 2 规划

- 鼠标轨迹平滑算法（Catmull-Rom 样条）
- 自动静音段剪辑
- Cursor 样式美化（圆形光标 + 点击波纹）
- 摄像头画中画
- 系统音频 / 麦克风录制
