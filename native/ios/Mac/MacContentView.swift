import SwiftUI
import WebKit

private let brandPurple = Color(red: 0.376, green: 0.251, blue: 0.682)

/// Puts the browser model's web view into the SwiftUI window.
private struct WebViewHost: NSViewRepresentable {
    let webView: WKWebView

    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

struct MacContentView: View {
    @ObservedObject var browser: BrowserModel
    @ObservedObject var updater: MacUpdater

    var body: some View {
        ZStack {
            WebViewHost(webView: browser.webView)

            if browser.isOffline {
                VStack(spacing: 16) {
                    Text(t("Unable to reach the site"))
                        .font(.title2.bold())
                        .multilineTextAlignment(.center)
                    Text(t("Check your internet connection and try again."))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                    Button(t("Try again")) { browser.goHome() }
                        .buttonStyle(.borderedProminent)
                        .tint(brandPurple)
                        .keyboardShortcut(.defaultAction)
                }
                .padding(28)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(nsColor: .windowBackgroundColor))
            }

            if updater.isDownloading {
                VStack(spacing: 12) {
                    Text(t("Downloading and checking the update…"))
                        .font(.headline)
                    ProgressView(value: updater.downloadProgress, total: 1.0)
                        .progressViewStyle(.linear)
                        .tint(brandPurple)
                    Text("\(Int(updater.downloadProgress * 100))%")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .padding(24)
                .frame(maxWidth: 360)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
                .shadow(radius: 10)
            }
        }
        .onDisappear { browser.pip.recall() }
        .onAppear {
            // Both objects live as long as the app, so plain references are fine here.
            let updater = updater
            let browser = browser
            browser.onCheckForUpdates = { updater.checkForUpdates(manual: true) }
            updater.onStatus = { status in browser.sendUpdateStatus(status) }
            updater.startAutomaticChecks()
        }
    }
}
