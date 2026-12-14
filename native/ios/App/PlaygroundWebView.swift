import SwiftUI
import WebKit

struct PlaygroundWebView: UIViewRepresentable {
    let url: URL
    let appVersion: String
    @Binding var isOffline: Bool
    @Binding var reloadTrigger: Int
    let onCheckUpdates: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    private static func hardwareModelIdentifier() -> String {
        return UIDevice.current.model
    }

    func makeUIView(context: Context) -> WKWebView {
        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "lcpcNative")

        #if arch(x86_64)
        let arch = "x64"
        #else
        let arch = "arm64"
        #endif

        let hwModel = Self.hardwareModelIdentifier()
        let deviceDict: [String: String] = [
            "os": "ios",
            "arch": arch,
            "manufacturer": "Apple",
            "model": hwModel
        ]
        let deviceJson = (try? JSONSerialization.data(withJSONObject: deviceDict))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "null"

        let bridgeScript = WKUserScript(
            source: """
            window.lcpcNative = {
              platform: 'ios',
              arch: '\(arch)',
              version: '\(appVersion)',
              deviceInfo: \(deviceJson),
              checkForUpdates: function() {
                window.webkit.messageHandlers.lcpcNative.postMessage('checkForUpdates');
                return Promise.resolve({ ok: true });
              }
            };
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        contentController.addUserScript(bridgeScript)

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.bouncesZoom = false
        webView.scrollView.keyboardDismissMode = .interactive
        webView.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 LearnCreatePlayChatNative/\(appVersion)"

        let refreshControl = UIRefreshControl()
        refreshControl.tintColor = UIColor(red: 0.376, green: 0.251, blue: 0.682, alpha: 1.0)
        refreshControl.addTarget(context.coordinator, action: #selector(Coordinator.handleRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refreshControl

        context.coordinator.webView = webView
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        if context.coordinator.lastReloadTrigger != reloadTrigger {
            context.coordinator.lastReloadTrigger = reloadTrigger
            uiView.load(URLRequest(url: url))
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private let parent: PlaygroundWebView
        weak var webView: WKWebView?
        var lastReloadTrigger: Int

        private let siteHost: String
        private let trustedAuthHosts: Set<String> = ["github.com", "api.github.com"]

        init(_ parent: PlaygroundWebView) {
            self.parent = parent
            self.lastReloadTrigger = parent.reloadTrigger
            self.siteHost = parent.url.host?.lowercased() ?? "learn-create-play-chat.vercel.app"
        }

        @objc func handleRefresh(_ sender: UIRefreshControl) {
            webView?.reload()
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if let body = message.body as? String, body == "checkForUpdates" {
                parent.onCheckUpdates()
            }
        }

        private func isAllowedInApp(_ target: URL) -> Bool {
            guard let host = target.host?.lowercased() else { return false }
            if host == siteHost { return true }
            if target.scheme == "https", trustedAuthHosts.contains(host) {
                let path = target.path
                return path.hasPrefix("/login") || path.hasPrefix("/sessions") || path.hasPrefix("/session")
            }
            return false
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let target = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            if navigationAction.targetFrame?.isMainFrame == false {
                decisionHandler(.allow)
                return
            }
            if isAllowedInApp(target) {
                decisionHandler(.allow)
                return
            }
            if let scheme = target.scheme?.lowercased(), ["https", "http", "mailto"].contains(scheme) {
                UIApplication.shared.open(target)
            }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
            DispatchQueue.main.async {
                self.parent.isOffline = false
            }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async {
                self.parent.isOffline = true
            }
        }

        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            if origin.host.lowercased() == siteHost {
                decisionHandler(.grant)
            } else {
                decisionHandler(.deny)
            }
        }
    }
}
