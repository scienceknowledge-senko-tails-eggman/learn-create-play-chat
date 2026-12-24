import AppKit
import SwiftUI
import WebKit

/// Quits the app when its only window closes, like most single-window Mac apps.
@MainActor
final class MacAppDelegate: NSObject, NSApplicationDelegate {
    weak var webView: WKWebView?
    private var isWaitingToQuit = false

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    /// Quitting at once would lose the page's last message, and this Mac would stay in "Who is here now".
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let webView, webView.url?.host == AppLinks.siteBaseURL.host else { return .terminateNow }
        isWaitingToQuit = true
        webView.callAsyncJavaScript(AppLinks.leavePageScript, arguments: [:], in: nil, in: .page) { [weak self] _ in
            self?.finishQuitting()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + AppLinks.leavePageSeconds) { [weak self] in
            self?.finishQuitting()
        }
        return .terminateLater
    }

    private func finishQuitting() {
        guard isWaitingToQuit else { return }
        isWaitingToQuit = false
        NSApp.reply(toApplicationShouldTerminate: true)
    }
}

@main
struct LearnCreatePlayChatMacApp: App {
    @NSApplicationDelegateAdaptor(MacAppDelegate.self) private var appDelegate
    @StateObject private var browser = BrowserModel()
    @StateObject private var updater = MacUpdater()

    var body: some Scene {
        // One main window, like the Electron app had.
        Window("Learn Create Play Chat", id: "main") {
            MacContentView(browser: browser, updater: updater)
                .frame(minWidth: 420, minHeight: 560)
                .onAppear { appDelegate.webView = browser.webView }
        }
        .defaultSize(width: 1280, height: 840)
        .commands {
            CommandGroup(after: .appInfo) {
                Button(t("Check for updates")) { updater.checkForUpdates(manual: true) }
            }
            CommandGroup(replacing: .newItem) {
                Button(t("Home")) { browser.goHome() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Button(t("Pip on Desktop")) { browser.pip.toggle(from: browser.webView) }
                Button(t("Downloads and apps")) { browser.open(path: "/downloads.html") }
            }
            CommandGroup(before: .toolbar) {
                Button(t("Reload")) { browser.reload() }
                    .keyboardShortcut("r", modifiers: .command)
                Divider()
                Button(t("Back")) { browser.goBack() }
                    .keyboardShortcut("[", modifiers: .command)
                Button(t("Forward")) { browser.goForward() }
                    .keyboardShortcut("]", modifiers: .command)
                Divider()
                Button(t("Actual size")) { browser.resetZoom() }
                    .keyboardShortcut("0", modifiers: .command)
                Button(t("Zoom in")) { browser.zoom(by: 0.1) }
                    .keyboardShortcut("+", modifiers: .command)
                Button(t("Zoom out")) { browser.zoom(by: -0.1) }
                    .keyboardShortcut("-", modifiers: .command)
                Divider()
            }
            CommandGroup(replacing: .help) {
                Button(t("Check for updates")) { updater.checkForUpdates(manual: true) }
                Button(t("Open the site in your browser")) { NSWorkspace.shared.open(AppLinks.siteBaseURL) }
            }
        }
    }
}
