import AppKit
import WebKit

/// Handles everything the web view asks the app to do: links, pop-ups, camera, dialogs, uploads and downloads.
final class MacWebViewHandler: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    weak var browser: BrowserModel?
    private let siteHost: String
    private var downloadDestinations: [ObjectIdentifier: URL] = [:]

    init(siteHost: String) {
        self.siteHost = siteHost
    }

    private func openInBrowserIfSafe(_ target: URL) {
        if let scheme = target.scheme?.lowercased(), ["https", "http", "mailto"].contains(scheme) {
            NSWorkspace.shared.open(target)
        }
    }

    // MARK: Messages from the page (window.lcpcNative)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? String else { return }
        Task { @MainActor in
            switch body {
            case "checkForUpdates": self.browser?.onCheckForUpdates?()
            case "retryConnection": self.browser?.goHome()
            default: break
            }
        }
    }

    // MARK: Which pages stay in the app

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let target = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        // Frames inside a page (videos, embeds) and blob/data links are part of the page itself.
        if navigationAction.targetFrame?.isMainFrame == false || ["blob", "data", "about"].contains(target.scheme ?? "") {
            decisionHandler(.allow)
            return
        }
        if AppLinks.opensInApp(target, siteHost: siteHost) {
            decisionHandler(.allow)
            return
        }
        openInBrowserIfSafe(target)
        decisionHandler(.cancel)
    }

    /// Links with target="_blank" or window.open: site pages load here, other sites open in the browser.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let target = navigationAction.request.url else { return nil }
        if AppLinks.opensInApp(target, siteHost: siteHost) {
            webView.load(navigationAction.request)
        } else {
            openInBrowserIfSafe(target)
        }
        return nil
    }

    // MARK: Offline screen

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        browser?.pip.recall()
        Task { @MainActor in self.browser?.isOffline = false }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // Cancelled loads and pages turned into downloads are not network problems.
        if code == NSURLErrorCancelled || code == 102 { return }
        Task { @MainActor in self.browser?.isOffline = true }
    }

    // MARK: Camera and microphone (only for the site itself)

    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void
    ) {
        decisionHandler(origin.host.lowercased() == siteHost ? .grant : .deny)
    }

    // MARK: JavaScript alert, confirm and prompt
    // Without these, WKWebView silently answers "no", which breaks every delete and rename button.

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
        completionHandler()
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor (String?) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = prompt
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.window.initialFirstResponder = field
        completionHandler(alert.runModal() == .alertFirstButtonReturn ? field.stringValue : nil)
    }

    // MARK: File uploads (<input type="file">)

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        if let window = webView.window {
            panel.beginSheetModal(for: window) { response in
                completionHandler(response == .OK ? panel.urls : nil)
            }
        } else {
            completionHandler(panel.runModal() == .OK ? panel.urls : nil)
        }
    }

    // MARK: Downloads (exports, blob: links, attachments) go to the Downloads folder

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void
    ) {
        let isAttachment = (navigationResponse.response as? HTTPURLResponse)?
            .value(forHTTPHeaderField: "Content-Disposition")?
            .lowercased()
            .hasPrefix("attachment") ?? false
        decisionHandler(isAttachment || !navigationResponse.canShowMIMEType ? .download : .allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping @MainActor (URL?) -> Void
    ) {
        let destination = Self.freeDownloadLocation(for: suggestedFilename)
        downloadDestinations[ObjectIdentifier(download)] = destination
        completionHandler(destination)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let fileURL = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
        NSWorkspace.shared.activateFileViewerSelecting([fileURL])
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadDestinations.removeValue(forKey: ObjectIdentifier(download))
    }

    /// "photo.png", then "photo 2.png", "photo 3.png"… so a download never replaces an existing file.
    static func freeDownloadLocation(for suggestedFilename: String) -> URL {
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let cleanName = suggestedFilename
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: ":", with: "_")
        let fileName = cleanName.isEmpty ? "download" : cleanName
        let baseName = (fileName as NSString).deletingPathExtension
        let fileExtension = (fileName as NSString).pathExtension
        var candidate = folder.appendingPathComponent(fileName)
        var number = 2
        while FileManager.default.fileExists(atPath: candidate.path) {
            let numberedName = fileExtension.isEmpty ? "\(baseName) \(number)" : "\(baseName) \(number).\(fileExtension)"
            candidate = folder.appendingPathComponent(numberedName)
            number += 1
        }
        return candidate
    }
}
