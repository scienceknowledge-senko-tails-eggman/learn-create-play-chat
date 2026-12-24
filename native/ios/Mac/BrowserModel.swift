import AppKit
import WebKit

/// Owns the one web view, so menu items and the offline screen can control it.
@MainActor
final class BrowserModel: ObservableObject {
    @Published var isOffline = false

    let webView: WKWebView
    let pip = DesktopPip()
    private let navigationHandler: MacWebViewHandler

    init() {
        let device = MacDevice.current()
        let contentController = WKUserContentController()

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.userContentController = contentController
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.isElementFullscreenEnabled = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        // "Safari" keeps sites that check the browser name working; the last part lets the site spot the app.
        config.applicationNameForUserAgent = "Safari/605.1.15 LearnCreatePlayChatNative/\(MacDevice.appVersion)"

        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true

        navigationHandler = MacWebViewHandler(siteHost: AppLinks.siteBaseURL.host?.lowercased() ?? "")
        navigationHandler.browser = self
        webView.navigationDelegate = navigationHandler
        webView.uiDelegate = navigationHandler
        contentController.add(navigationHandler, name: "lcpcNative")
        contentController.addUserScript(WKUserScript(
            source: Self.bridgeScript(device: device),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))

        goHome()
    }

    /// The same `window.lcpcNative` object the Electron app gave the site, so nothing on the site has to change.
    private static func bridgeScript(device: MacDevice) -> String {
        func json(_ value: Any) -> String {
            guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]) else {
                return "null"
            }
            return String(data: data, encoding: .utf8) ?? "null"
        }
        return """
        (() => {
          const send = (message) => window.webkit.messageHandlers.lcpcNative.postMessage(message);
          const updateListeners = new Set();
          window.lcpcNative = {
            platform: 'darwin',
            arch: \(json(device.processorArchitecture)),
            version: \(json(MacDevice.appVersion)),
            deviceInfo: \(json(device.siteDeviceInfo)),
            checkForUpdates: () => { send('checkForUpdates'); return Promise.resolve({ ok: true }); },
            retryConnection: () => { send('retryConnection'); return Promise.resolve({ ok: true }); },
            onUpdateStatus: (callback) => {
              if (typeof callback !== 'function') return () => {};
              updateListeners.add(callback);
              return () => updateListeners.delete(callback);
            },
            // The app calls this to tell the page about update progress.
            receiveUpdateStatus: (status) => { updateListeners.forEach((callback) => callback(status)); },
          };
        })();
        """
    }

    func goHome() {
        isOffline = false
        webView.load(URLRequest(url: AppLinks.siteBaseURL))
    }

    func open(path: String) {
        guard let target = URL(string: path, relativeTo: AppLinks.siteBaseURL) else { return }
        isOffline = false
        webView.load(URLRequest(url: target))
    }

    func reload() {
        if isOffline || webView.url == nil {
            goHome()
        } else {
            webView.reload()
        }
    }

    func goBack() { if webView.canGoBack { webView.goBack() } }
    func goForward() { if webView.canGoForward { webView.goForward() } }
    func resetZoom() { webView.pageZoom = 1 }
    func zoom(by step: CGFloat) { webView.pageZoom = min(3, max(0.5, webView.pageZoom + step)) }

    func sendUpdateStatus(_ status: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: status),
              let text = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.lcpcNative?.receiveUpdateStatus?.(\(text))")
    }

    var onCheckForUpdates: (() -> Void)?
}
