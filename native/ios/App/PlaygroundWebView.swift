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
        config.applicationNameForUserAgent = "Mobile/15E148 Safari/604.1 LearnCreatePlayChatNative/\(appVersion)"

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.bouncesZoom = false
        webView.scrollView.keyboardDismissMode = .interactive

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

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
        private let parent: PlaygroundWebView
        weak var webView: WKWebView?
        var lastReloadTrigger: Int

        private let siteHost: String

        init(_ parent: PlaygroundWebView) {
            self.parent = parent
            self.lastReloadTrigger = parent.reloadTrigger
            self.siteHost = parent.url.host?.lowercased() ?? "learn-create-play-chat.vercel.app"
            super.init()
            NotificationCenter.default.addObserver(
                self, selector: #selector(appWentToBackground),
                name: UIApplication.didEnterBackgroundNotification, object: nil)
        }

        /// iOS pauses the app soon after it closes. Ask for a little time, so the site hears that this phone left.
        @objc private func appWentToBackground() {
            guard let webView, webView.url?.host?.lowercased() == siteHost else { return }
            let application = UIApplication.shared
            var task = UIBackgroundTaskIdentifier.invalid
            let finish = {
                guard task != .invalid else { return }
                application.endBackgroundTask(task)
                task = .invalid
            }
            task = application.beginBackgroundTask(withName: "Leave the site", expirationHandler: finish)
            webView.callAsyncJavaScript(AppLinks.leavePageScript, arguments: [:], in: nil, in: .page) { _ in finish() }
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
            AppLinks.opensInApp(target, siteHost: siteHost)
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
            if navigationAction.shouldPerformDownload {
                decisionHandler(.download)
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
                PipShortcut.page = webView
                PipShortcut.showIfReady()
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

        // MARK: Links that open a new window (target="_blank" or window.open)

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            guard let target = navigationAction.request.url else { return nil }
            if isAllowedInApp(target) {
                webView.load(navigationAction.request)
            } else if let scheme = target.scheme?.lowercased(), ["https", "http", "mailto"].contains(scheme) {
                UIApplication.shared.open(target)
            }
            return nil
        }

        // MARK: JavaScript alert, confirm, and prompt
        // Without these, WKWebView silently returns false/nil, which breaks every delete and rename button.

        private func presentAlert(_ alert: UIAlertController, fallback: () -> Void) {
            guard let presenter = Self.topViewController() else {
                fallback()
                return
            }
            presenter.present(alert, animated: true)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptAlertPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping () -> Void
        ) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: t("OK"), style: .default) { _ in completionHandler() })
            presentAlert(alert, fallback: completionHandler)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptConfirmPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping (Bool) -> Void
        ) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: t("Cancel"), style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: t("OK"), style: .default) { _ in completionHandler(true) })
            presentAlert(alert) { completionHandler(false) }
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptTextInputPanelWithPrompt prompt: String,
            defaultText: String?,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping (String?) -> Void
        ) {
            let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            alert.addTextField { field in field.text = defaultText }
            alert.addAction(UIAlertAction(title: t("Cancel"), style: .cancel) { _ in completionHandler(nil) })
            alert.addAction(UIAlertAction(title: t("OK"), style: .default) { _ in
                completionHandler(alert.textFields?.first?.text ?? "")
            })
            presentAlert(alert) { completionHandler(nil) }
        }

        // MARK: File downloads (exports, blob: links, attachments)

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationResponse: WKNavigationResponse,
            decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
        ) {
            let isAttachment = (navigationResponse.response as? HTTPURLResponse)?
                .value(forHTTPHeaderField: "Content-Disposition")?
                .lowercased()
                .hasPrefix("attachment") ?? false
            if isAttachment || !navigationResponse.canShowMIMEType {
                decisionHandler(.download)
            } else {
                decisionHandler(.allow)
            }
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        private var downloadDestinations: [ObjectIdentifier: URL] = [:]

        func download(
            _ download: WKDownload,
            decideDestinationUsing response: URLResponse,
            suggestedFilename: String,
            completionHandler: @escaping (URL?) -> Void
        ) {
            let folder = FileManager.default.temporaryDirectory
                .appendingPathComponent("downloads-\(UUID().uuidString)", isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            } catch {
                completionHandler(nil)
                return
            }
            let safeName = suggestedFilename.isEmpty ? "download" : suggestedFilename
            let destination = folder.appendingPathComponent(safeName)
            downloadDestinations[ObjectIdentifier(download)] = destination
            completionHandler(destination)
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let fileURL = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
            DispatchQueue.main.async {
                guard let presenter = Self.topViewController() else { return }
                let sheet = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = presenter.view
                sheet.popoverPresentationController?.sourceRect = CGRect(
                    x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
                presenter.present(sheet, animated: true)
            }
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            downloadDestinations.removeValue(forKey: ObjectIdentifier(download))
        }

        private static func topViewController() -> UIViewController? {
            let root = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow }?
                .rootViewController
            var top = root
            while let presented = top?.presentedViewController {
                top = presented
            }
            return top
        }
    }
}
