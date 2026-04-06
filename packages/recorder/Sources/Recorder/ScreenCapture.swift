import Foundation
import CoreGraphics
import AVFoundation
import CoreMedia
import CoreVideo
import AppKit
import ScreenCaptureKit

class ScreenRecorder: NSObject, SCStreamOutput, SCStreamDelegate {
    private let args: CLIArgs

    // 视频写入
    private var assetWriter: AVAssetWriter?
    private var videoInput: AVAssetWriterInput?
    private var pixelBufferAdaptor: AVAssetWriterInputPixelBufferAdaptor?
    private var systemAudioInput: AVAssetWriterInput?

    // 麦克风写入
    private var micFile: AVAudioFile?
    private var audioEngine: AVAudioEngine?

    private var scStream: SCStream?
    private var frameCount: Int64 = 0
    private var isStarted = false
    private var cropRect: CGRect? = nil

    // 视频/音频时间戳基准（第一帧视频的 PTS）
    private var firstAudioTime: CMTime?

    init(args: CLIArgs, epoch: Date) {
        self.args = args
    }

    func start() async throws {
        fputs("[step1] start() called\n", stderr)
        let displayID = CGMainDisplayID()
        fputs("[step2] displayID=\(displayID)\n", stderr)

        let displayMode = CGDisplayCopyDisplayMode(displayID)
        let physicalWidth = displayMode?.pixelWidth ?? CGDisplayPixelsWide(displayID)
        let physicalHeight = displayMode?.pixelHeight ?? CGDisplayPixelsHigh(displayID)

        let screenFrame = NSScreen.main?.frame ?? CGRect(x: 0, y: 0, width: physicalWidth, height: physicalHeight)
        let scaleX = Double(physicalWidth) / Double(screenFrame.width)
        let scaleY = Double(physicalHeight) / Double(screenFrame.height)
        print("Screen physical: \(physicalWidth)x\(physicalHeight), logical: \(Int(screenFrame.width))x\(Int(screenFrame.height)), scale: \(scaleX)x\(scaleY)")
        fputs("[step3] screen info done\n", stderr)

        if let area = args.area {
            cropRect = CGRect(
                x: area.origin.x * scaleX,
                y: area.origin.y * scaleY,
                width: area.width * scaleX,
                height: area.height * scaleY
            )
        }

        let outWidth = cropRect != nil ? Int(cropRect!.width) : physicalWidth
        let outHeight = cropRect != nil ? Int(cropRect!.height) : physicalHeight

        // 初始化 AVAssetWriter
        fputs("[step4] initializing AVAssetWriter\n", stderr)
        let outputURL = URL(fileURLWithPath: args.output)
        try? FileManager.default.removeItem(at: outputURL)
        assetWriter = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)

        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: outWidth,
            AVVideoHeightKey: outHeight,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: 8_000_000,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
            ]
        ]
        videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        videoInput!.expectsMediaDataInRealTime = true
        let sourcePixelBufferAttributes: [String: Any] = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: outWidth,
            kCVPixelBufferHeightKey as String: outHeight,
        ]
        pixelBufferAdaptor = AVAssetWriterInputPixelBufferAdaptor(
            assetWriterInput: videoInput!,
            sourcePixelBufferAttributes: sourcePixelBufferAttributes
        )
        assetWriter!.add(videoInput!)

        if args.captureSystemAudio {
            let audioSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: 48000,
                AVNumberOfChannelsKey: 2,
                AVEncoderBitRateKey: 192_000,
            ]
            systemAudioInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
            systemAudioInput!.expectsMediaDataInRealTime = true
            assetWriter!.add(systemAudioInput!)
        }

        // 麦克风录制：失败只警告，不中断主录制流程
        fputs("[step5] mic setup (captureMic=\(args.captureMic))\n", stderr)
        if args.captureMic {
            do {
                try setupMicRecorder()
            } catch {
                fputs("Warning: mic setup failed: \(error). Continuing without mic.\n", stderr)
            }
        }

        // 配置 SCStream
        fputs("[step6] calling SCShareableContent...\n", stderr)
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        fputs("[step7] SCShareableContent done, displays=\(content.displays.count)\n", stderr)
        guard let display = content.displays.first(where: { $0.displayID == displayID }) else {
            throw NSError(domain: "Recorder", code: 4, userInfo: [NSLocalizedDescriptionKey: "Display not found"])
        }

        let filter = SCContentFilter(display: display, excludingApplications: [], exceptingWindows: [])

        let config = SCStreamConfiguration()
        config.width = physicalWidth
        config.height = physicalHeight
        config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(args.fps))
        config.pixelFormat = kCVPixelFormatType_32BGRA
        config.showsCursor = !args.hideCursor

        if args.captureSystemAudio {
            config.capturesAudio = true
            config.sampleRate = 48000
            config.channelCount = 2
        }

        scStream = SCStream(filter: filter, configuration: config, delegate: self)
        fputs("[step8] SCStream created, adding outputs...\n", stderr)
        try scStream!.addStreamOutput(self, type: .screen, sampleHandlerQueue: DispatchQueue(label: "recorder.frames"))
        if args.captureSystemAudio {
            try scStream!.addStreamOutput(self, type: .audio, sampleHandlerQueue: DispatchQueue(label: "recorder.audio"))
        }

        fputs("[step9] calling startCapture...\n", stderr)
        try await scStream!.startCapture()
        print("Recording started. Send SIGTERM to stop.")
        fflush(stdout)
        fputs("[step10] Recording started OK\n", stderr)
    }

    // MARK: - 麦克风设置

    private func setupMicRecorder() throws {
        let micURL = URL(fileURLWithPath: args.micOutput)
        try? FileManager.default.removeItem(at: micURL)

        let engine = AVAudioEngine()
        audioEngine = engine
        let inputNode = engine.inputNode
        let format = inputNode.inputFormat(forBus: 0)

        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "Recorder", code: 5, userInfo: [NSLocalizedDescriptionKey: "Invalid mic format (permission denied?)"])
        }

        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: format.sampleRate,
            AVNumberOfChannelsKey: format.channelCount,
            AVEncoderBitRateKey: 128_000,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
        ]
        micFile = try AVAudioFile(forWriting: micURL, settings: settings)

        inputNode.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
            guard let self = self, let file = self.micFile else { return }
            try? file.write(from: buffer)
        }

        try engine.start()
        print("Microphone recording started.")
        fflush(stdout)
    }

    // MARK: - SCStreamOutput

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        if type == .screen {
            handleVideoFrame(sampleBuffer)
        } else if type == .audio {
            handleSystemAudioFrame(sampleBuffer)
        }
    }

    private func handleVideoFrame(_ sampleBuffer: CMSampleBuffer) {
        guard let imageBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        guard let videoInput = videoInput, let adaptor = pixelBufferAdaptor else { return }

        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)

        if !isStarted {
            firstAudioTime = pts  // 用同一个基准时间
            assetWriter?.startWriting()
            assetWriter?.startSession(atSourceTime: .zero)
            isStarted = true
        }

        guard videoInput.isReadyForMoreMediaData else { return }

        let finalBuffer: CVPixelBuffer
        if let crop = cropRect {
            guard let cropped = cropPixelBuffer(imageBuffer, to: crop) else { return }
            finalBuffer = cropped
        } else {
            finalBuffer = imageBuffer
        }

        let presentationTime = CMTimeSubtract(pts, firstAudioTime!)
        adaptor.append(finalBuffer, withPresentationTime: presentationTime)
        frameCount += 1
    }

    private func handleSystemAudioFrame(_ sampleBuffer: CMSampleBuffer) {
        guard let audioInput = systemAudioInput, isStarted else { return }
        guard audioInput.isReadyForMoreMediaData else { return }

        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        let relativeTime = CMTimeSubtract(pts, firstAudioTime!)

        guard let adjusted = adjustSampleBufferTime(sampleBuffer, to: relativeTime) else {
            audioInput.append(sampleBuffer)
            return
        }
        audioInput.append(adjusted)
    }

    private func adjustSampleBufferTime(_ buffer: CMSampleBuffer, to time: CMTime) -> CMSampleBuffer? {
        var timing = CMSampleTimingInfo(
            duration: CMSampleBufferGetDuration(buffer),
            presentationTimeStamp: time,
            decodeTimeStamp: .invalid
        )
        var out: CMSampleBuffer?
        CMSampleBufferCreateCopyWithNewTiming(
            allocator: kCFAllocatorDefault,
            sampleBuffer: buffer,
            sampleTimingEntryCount: 1,
            sampleTimingArray: &timing,
            sampleBufferOut: &out
        )
        return out
    }

    // MARK: - SCStreamDelegate

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        fputs("SCStream error: \(error)\n", stderr)
    }

    // MARK: - Crop

    private func cropPixelBuffer(_ src: CVPixelBuffer, to rect: CGRect) -> CVPixelBuffer? {
        CVPixelBufferLockBaseAddress(src, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(src, .readOnly) }

        let srcWidth = CVPixelBufferGetWidth(src)
        let srcHeight = CVPixelBufferGetHeight(src)
        let cropX = max(0, Int(rect.origin.x))
        let cropY = max(0, Int(rect.origin.y))
        let cropW = min(Int(rect.width), srcWidth - cropX)
        let cropH = min(Int(rect.height), srcHeight - cropY)
        guard cropW > 0, cropH > 0 else { return nil }

        guard let srcBase = CVPixelBufferGetBaseAddress(src) else { return nil }
        let bytesPerRow = CVPixelBufferGetBytesPerRow(src)
        let bytesPerPixel = 4

        var dstBuffer: CVPixelBuffer?
        let status = CVPixelBufferCreate(kCFAllocatorDefault, cropW, cropH, kCVPixelFormatType_32BGRA, nil, &dstBuffer)
        guard status == kCVReturnSuccess, let dst = dstBuffer else { return nil }

        CVPixelBufferLockBaseAddress(dst, [])
        defer { CVPixelBufferUnlockBaseAddress(dst, []) }

        guard let dstBase = CVPixelBufferGetBaseAddress(dst) else { return nil }
        let dstBytesPerRow = CVPixelBufferGetBytesPerRow(dst)

        for row in 0..<cropH {
            let srcOffset = (cropY + row) * bytesPerRow + cropX * bytesPerPixel
            let dstOffset = row * dstBytesPerRow
            memcpy(dstBase.advanced(by: dstOffset), srcBase.advanced(by: srcOffset), cropW * bytesPerPixel)
        }

        return dst
    }

    // MARK: - Stop

    func stop() async {
        // 先等 SCStream 完全停止，再 finalize AVAssetWriter
        try? await self.scStream?.stopCapture()

        // 停止麦克风（同步，快速）
        audioEngine?.inputNode.removeTap(onBus: 0)
        audioEngine?.stop()
        micFile = nil

        videoInput?.markAsFinished()
        systemAudioInput?.markAsFinished()

        fputs("[stop] assetWriter status=\(assetWriter?.status.rawValue ?? -1)\n", stderr)

        // 等待 finishWriting 自然完成（Electron 侧有 15s SIGKILL 兜底）
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            self.assetWriter?.finishWriting {
                fputs("[stop] finishWriting done, status=\(self.assetWriter?.status.rawValue ?? -1), error=\(String(describing: self.assetWriter?.error))\n", stderr)
                cont.resume()
            }
        }

        print("Recording stopped. Frames: \(frameCount)")
        fflush(stdout)
    }
}
