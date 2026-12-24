import AppKit
import SwiftUI

/// Quits the app when its only window closes, like most single-window Mac apps.
final class MacAppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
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
        }
        .defaultSize(width: 1280, height: 840)
        .commands {
            CommandGroup(after: .appInfo) {
                Button("Check for Updates…") { updater.checkForUpdates(manual: true) }
            }
            CommandGroup(replacing: .newItem) {
                Button("Home") { browser.goHome() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Button("Pip on Desktop") { browser.pip.toggle(from: browser.webView) }
                Button("Downloads & Native Apps") { browser.open(path: "/downloads.html") }
            }
            CommandGroup(before: .toolbar) {
                Button("Reload") { browser.reload() }
                    .keyboardShortcut("r", modifiers: .command)
                Divider()
                Button("Back") { browser.goBack() }
                    .keyboardShortcut("[", modifiers: .command)
                Button("Forward") { browser.goForward() }
                    .keyboardShortcut("]", modifiers: .command)
                Divider()
                Button("Actual Size") { browser.resetZoom() }
                    .keyboardShortcut("0", modifiers: .command)
                Button("Zoom In") { browser.zoom(by: 0.1) }
                    .keyboardShortcut("+", modifiers: .command)
                Button("Zoom Out") { browser.zoom(by: -0.1) }
                    .keyboardShortcut("-", modifiers: .command)
                Divider()
            }
            CommandGroup(replacing: .help) {
                Button("Check for Updates…") { updater.checkForUpdates(manual: true) }
                Button("Open Main Site in Browser") { NSWorkspace.shared.open(AppLinks.siteBaseURL) }
            }
        }
    }
}
