/*
 * What it does: Lets Pip jump onto the Mac desktop and return on a click.
 * Branch: main
 * Connects to: BrowserModel.swift, MacApp.swift
 */
import AppKit
import WebKit

@MainActor
final class DesktopPip: NSObject {
    private var panel: NSPanel?
    private weak var browser: WKWebView?
    private var journey: Task<Void, Never>?
    private let size: CGFloat = 80
    private var opening = false

    func toggle(from webView: WKWebView) {
        if panel != nil { recall(); return }
        guard !opening, webView.url?.host == AppLinks.siteBaseURL.host else { return }
        opening = true
        webView.evaluateJavaScript("window.pipFrames?.()") { [weak self, weak webView] result, _ in
            guard let self else { return }
            self.opening = false
            guard let webView, webView.window != nil,
                  let frames = result as? [String], [1, 4].contains(frames.count) else { return }
            let images = frames.compactMap(Self.picture)
            guard images.count == frames.count else { return }
            self.show(images, from: webView)
        }
    }

    private static func picture(_ frame: String) -> NSImage? {
        let prefix = "data:image/png;base64,"
        guard frame.hasPrefix(prefix), frame.count < 12000,
              let data = Data(base64Encoded: String(frame.dropFirst(prefix.count))),
              let image = NSImage(data: data) else { return nil }
        image.size = NSSize(width: 80, height: 80)
        return image
    }

    private func show(_ frames: [NSImage], from webView: WKWebView) {
        guard let area = webView.window?.screen?.visibleFrame else { return }
        browser = webView
        let end = NSPoint(x: area.maxX - size, y: area.minY)
        let bounds = NSRect(origin: end, size: NSSize(width: size, height: size))
        let window = NSPanel(contentRect: bounds, styleMask: [.borderless, .nonactivatingPanel],
                             backing: .buffered, defer: false)
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = false
        window.hidesOnDeactivate = false
        window.level = .floating
        window.isReleasedWhenClosed = false
        let button = NSButton(image: frames[0], target: self, action: #selector(recall))
        button.isBordered = false
        button.setAccessibilityLabel(t("Return Pip to the app"))
        window.contentView = button
        panel = window
        webView.evaluateJavaScript("window.pipAway?.(true)")
        window.orderFrontRegardless()
        guard frames.count > 1, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
        journey = Task {
            let lane = min(480, area.width - size)
            let duration = 48
            var backwards = false
            while !Task.isCancelled {
                for tick in 0...duration {
                    guard !Task.isCancelled else { return }
                    let progress = CGFloat(tick) / CGFloat(duration)
                    let jump = sin(progress * .pi) * 92
                    let distance = lane * (backwards ? progress : 1 - progress)
                    window.setFrameOrigin(NSPoint(x: end.x - distance, y: end.y + jump))
                    button.image = frames[(17..<32).contains(tick) ? 2 : tick % 2]
                    try? await Task.sleep(for: .milliseconds(90))
                }
                button.image = frames[3]
                backwards.toggle()
                try? await Task.sleep(for: .seconds(14))
            }
        }
    }

    @objc func recall() {
        guard let panel else { return }
        journey?.cancel()
        journey = nil
        panel.close()
        self.panel = nil
        browser?.evaluateJavaScript("window.pipAway?.(false)")
    }
}
