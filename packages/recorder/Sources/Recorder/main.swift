import Foundation
import AVFoundation
import CoreGraphics

// 禁用 stdout 全缓冲，确保 pipe 模式下 print 能即时被 Node.js 读到
setvbuf(stdout, nil, _IONBF, 0)

// 最早的诊断输出，不在 Task 里，进程一启动就打
fputs("[recorder] binary started, pid=\(ProcessInfo.processInfo.processIdentifier)\n", stderr)
fflush(stderr)

// ─── CLI 参数解析 ──────────────────────────────────────────

struct CLIArgs {
    var output: String = "output.mp4"
    var eventsOutput: String = "events.json"
    var fps: Int = 60
    var width: Int = 1920
    var height: Int = 1080
    var area: CGRect? = nil
    var hideCursor: Bool = false
    var captureSystemAudio: Bool = false
    var captureMic: Bool = false
    var micOutput: String = "mic.m4a"
}

func parseArgs() -> CLIArgs {
    var args = CLIArgs()
    let argv = CommandLine.arguments
    var i = 1
    while i < argv.count {
        switch argv[i] {
        case "--output":
            i += 1; args.output = argv[i]
        case "--events":
            i += 1; args.eventsOutput = argv[i]
        case "--fps":
            i += 1; args.fps = Int(argv[i]) ?? 60
        case "--width":
            i += 1; args.width = Int(argv[i]) ?? 1920
        case "--height":
            i += 1; args.height = Int(argv[i]) ?? 1080
        case "--area":
            i += 1
            let parts = argv[i].split(separator: ",").compactMap { Double($0) }
            if parts.count == 4 {
                args.area = CGRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
            }
        case "--hide-cursor":
            args.hideCursor = true
        case "--audio-system":
            args.captureSystemAudio = true
        case "--audio-mic":
            args.captureMic = true
        case "--mic-output":
            i += 1; args.micOutput = argv[i]
        default: break
        }
        i += 1
    }
    return args
}

// ─── 主程序 ────────────────────────────────────────────────

let args = parseArgs()
let epoch = Date()
var mouseEvents: [[String: Any]] = []
var recorder: ScreenRecorder?

// 鼠标事件监听（CGEventTap）
func setupMouseTracking() {
    let eventMask: CGEventMask = (1 << CGEventType.mouseMoved.rawValue)
        | (1 << CGEventType.leftMouseDown.rawValue)
        | (1 << CGEventType.rightMouseDown.rawValue)
        | (1 << CGEventType.scrollWheel.rawValue)

    let tap = CGEvent.tapCreate(
        tap: .cgSessionEventTap,
        place: .headInsertEventTap,
        options: .listenOnly,
        eventsOfInterest: eventMask,
        callback: { _, type, event, _ -> Unmanaged<CGEvent>? in
            let loc = event.location
            let timeMs = Int(Date().timeIntervalSince(epoch) * 1000)

            var entry: [String: Any] = [
                "time": timeMs,
                "x": Int(loc.x),
                "y": Int(loc.y),
            ]

            switch type {
            case .mouseMoved:
                entry["type"] = "move"
            case .leftMouseDown:
                entry["type"] = "click"
                entry["button"] = "left"
            case .rightMouseDown:
                entry["type"] = "click"
                entry["button"] = "right"
            default:
                break
            }

            if entry["type"] != nil {
                mouseEvents.append(entry)
            }

            return Unmanaged.passRetained(event)
        },
        userInfo: nil
    )

    if let tap = tap {
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        print("Mouse tracking enabled")
    } else {
        fputs("Warning: CGEvent tap creation failed (may need Accessibility permission)\n", stderr)
    }
}

// 保存事件到 JSON
func saveEvents() {
    guard let data = try? JSONSerialization.data(withJSONObject: mouseEvents, options: .prettyPrinted) else { return }
    try? data.write(to: URL(fileURLWithPath: args.eventsOutput))
}

// SIGTERM 处理 → 停止录制、保存事件、退出
signal(SIGTERM, SIG_IGN)
let sigSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
sigSource.setEventHandler {
    saveEvents()
    Task { @MainActor in
        await recorder?.stop()
        exit(0)
    }
}
sigSource.resume()

// 启动录制
Task {
    do {
        if !args.hideCursor { setupMouseTracking() }
        recorder = ScreenRecorder(args: args, epoch: epoch)
        try await recorder!.start()
    } catch {
        fputs("Error: \(error)\n", stderr)
        exit(1)
    }
}

RunLoop.main.run()
