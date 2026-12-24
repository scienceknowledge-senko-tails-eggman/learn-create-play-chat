/*
 * What it does: Opens Pip from Shortcuts, including a shortcut saved to the home screen.
 * Branch: main
 * Connects to: PlaygroundWebView.swift
 */
import AppIntents
import WebKit

struct OpenPip: AppIntent {
    static var title: LocalizedStringResource = "Open Pip"
    static var openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        PipShortcut.pending = true
        PipShortcut.showIfReady()
        return .result()
    }
}

@MainActor
enum PipShortcut {
    static weak var page: WKWebView?
    static var pending = false

    // A cold launch finishes loading after the shortcut has already run.
    static func showIfReady() {
        guard pending, let page, !page.isLoading, page.url?.host == AppLinks.siteBaseURL.host else { return }
        pending = false
        page.evaluateJavaScript("document.getElementById('pip-helper')?.click()")
    }
}
