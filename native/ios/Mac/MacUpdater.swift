import AppKit
import CryptoKit
import Foundation

private struct ReleaseManifest: Decodable {
    let version: String
    let platforms: [String: ReleasePlatform]?
}

private struct ReleasePlatform: Decodable {
    let assets: [ReleaseAsset]
}

private struct ReleaseAsset: Decodable {
    let name: String
    let arch: String
    let kind: String?
    let sha256: String?
    let downloadUrl: String
}

/// Downloads one file and reports how far along it is.
private final class ProgressDownloader: NSObject, URLSessionDownloadDelegate {
    private let onProgress: @Sendable (Double) -> Void
    private let savedFile: URL
    private var continuation: CheckedContinuation<URL, Error>?

    init(savedFile: URL, onProgress: @escaping @Sendable (Double) -> Void) {
        self.savedFile = savedFile
        self.onProgress = onProgress
    }

    func download(from url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let config = URLSessionConfiguration.ephemeral
            // Wait up to 30 s for data to start, and up to 30 min in total for slow connections.
            config.timeoutIntervalForRequest = 30
            config.timeoutIntervalForResource = 1800
            let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
            session.downloadTask(with: url).resume()
        }
    }

    func urlSession(
        _ session: URLSession,
        downloadTask: URLSessionDownloadTask,
        didWriteData bytesWritten: Int64,
        totalBytesWritten: Int64,
        totalBytesExpectedToWrite: Int64
    ) {
        guard totalBytesExpectedToWrite > 0 else { return }
        onProgress(min(1, max(0, Double(totalBytesWritten) / Double(totalBytesExpectedToWrite))))
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        defer { session.finishTasksAndInvalidate() }
        guard let response = downloadTask.response as? HTTPURLResponse,
              (200...299).contains(response.statusCode),
              let finalURL = response.url,
              AppLinks.isTrustedDownloadURL(finalURL) else {
            finish(.failure(URLError(.badServerResponse)))
            return
        }
        do {
            try FileManager.default.moveItem(at: location, to: savedFile)
            finish(.success(savedFile))
        } catch {
            finish(.failure(error))
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error else { return }
        session.finishTasksAndInvalidate()
        finish(.failure(error))
    }

    private func finish(_ result: Result<URL, Error>) {
        continuation?.resume(with: result)
        continuation = nil
    }
}

private struct UpdateError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

/// Checks the site for a newer Mac app, then downloads, checks and swaps it in place, and reopens the app.
@MainActor
final class MacUpdater: ObservableObject {
    @Published var isDownloading = false
    @Published var downloadProgress: Double = 0

    /// Sends progress to the page, like the Electron app's `onUpdateStatus`.
    var onStatus: (([String: Any]) -> Void)?

    private var isChecking = false
    private var repeatTimer: Timer?
    private static let hoursBetweenChecks: TimeInterval = 4

    func startAutomaticChecks() {
        guard repeatTimer == nil else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
            self?.checkForUpdates(manual: false)
        }
        repeatTimer = Timer.scheduledTimer(withTimeInterval: Self.hoursBetweenChecks * 3600, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.checkForUpdates(manual: false) }
        }
    }

    private func report(_ state: String, _ details: [String: Any] = [:]) {
        var status = details
        status["state"] = state
        status["version"] = MacDevice.appVersion
        onStatus?(status)
    }

    func checkForUpdates(manual: Bool) {
        guard !isChecking, !isDownloading else { return }
        isChecking = true
        report("checking")
        Task {
            defer { isChecking = false }
            do {
                var request = URLRequest(url: AppLinks.releasesAPIURL)
                request.setValue("application/json", forHTTPHeaderField: "Accept")
                request.timeoutInterval = 12
                let (data, response) = try await URLSession.shared.data(for: request)
                guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                    throw UpdateError(t("The update server did not answer."))
                }
                let manifest = try JSONDecoder().decode(ReleaseManifest.self, from: data)
                if AppLinks.compareVersions(manifest.version, MacDevice.appVersion) <= 0 {
                    report("up-to-date", ["latestVersion": manifest.version])
                    if manual {
                        showMessage(t("You are up to date (v{version}).", ["version": MacDevice.appVersion]),
                                    detail: t("The app stays synced with the main site automatically."))
                    }
                    return
                }
                offerUpdate(manifest)
            } catch {
                report("error", ["message": error.localizedDescription])
                if manual {
                    showMessage(t("Could not check for updates right now."),
                                detail: t("Check your internet connection and try again."))
                }
            }
        }
    }

    private func offerUpdate(_ manifest: ReleaseManifest) {
        let assets = manifest.platforms?["macos"]?.assets ?? []
        let architecture = MacDevice.current().processorArchitecture
        let zipAsset = assets.first { $0.arch == architecture && $0.kind == "zip" }
        let anyAsset = zipAsset ?? assets.first { $0.arch == architecture } ?? assets.first
        let downloadsPage = AppLinks.siteBaseURL.appendingPathComponent("downloads.html")
        let fallbackURL = anyAsset.flatMap { URL(string: $0.downloadUrl, relativeTo: AppLinks.siteBaseURL)?.absoluteURL }
            ?? downloadsPage
        report("available", ["latestVersion": manifest.version, "downloadUrl": fallbackURL.absoluteString])

        let canSwapInPlace = zipAsset != nil && Self.installLocationProblem() == nil
        let alert = NSAlert()
        alert.messageText = t("Learn Create Play Chat v{version} is ready to install.", ["version": manifest.version])
        let currentVersion = t("You are running v{version}.", ["version": MacDevice.appVersion])
        if canSwapInPlace {
            alert.informativeText = currentVersion + " " + t("The app will download the update, check it, install it, and reopen.")
            alert.addButton(withTitle: t("Install and restart"))
        } else {
            alert.informativeText = currentVersion + " "
                + (Self.installLocationProblem() ?? t("Open the downloads page to get the new version."))
            alert.addButton(withTitle: t("Open download"))
        }
        alert.addButton(withTitle: t("Later"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        guard canSwapInPlace, let zipAsset,
              let zipURL = URL(string: zipAsset.downloadUrl, relativeTo: AppLinks.siteBaseURL)?.absoluteURL else {
            NSWorkspace.shared.open(fallbackURL)
            return
        }
        Task { await install(zipAsset, from: zipURL, version: manifest.version, fallbackURL: fallbackURL) }
    }

    /// Explains why the app cannot replace itself, or nil when it can.
    private static func installLocationProblem() -> String? {
        let bundlePath = Bundle.main.bundleURL.path
        // macOS runs apps opened straight from a download or disk image from a hidden read-only copy.
        if bundlePath.contains("/AppTranslocation/") || bundlePath.hasPrefix("/Volumes/") {
            return t("Move Learn Create Play Chat into your Applications folder first, then check again.")
        }
        return nil
    }

    private func install(_ asset: ReleaseAsset, from zipURL: URL, version: String, fallbackURL: URL) async {
        isDownloading = true
        downloadProgress = 0
        report("downloading", ["latestVersion": version, "percent": 0])
        do {
            guard AppLinks.isTrustedDownloadURL(zipURL) else { throw UpdateError(t("The update link is not trusted.")) }
            let workFolder = FileManager.default.temporaryDirectory
                .appendingPathComponent("lcpc-update-\(UUID().uuidString)", isDirectory: true)
            try FileManager.default.createDirectory(at: workFolder, withIntermediateDirectories: true)
            let downloader = ProgressDownloader(savedFile: workFolder.appendingPathComponent("update.zip")) { [weak self] progress in
                Task { @MainActor in
                    self?.downloadProgress = progress
                    self?.report("downloading", ["latestVersion": version, "percent": Int(progress * 100)])
                }
            }
            let zipFile = try await downloader.download(from: zipURL)
            report("installing", ["latestVersion": version])
            let newBundle = try await Task.detached {
                try Self.checkAndUnpack(zipFile, expectedSHA256: asset.sha256, into: workFolder)
            }.value
            try startSwapAndQuit(newBundle: newBundle, workFolder: workFolder)
        } catch {
            isDownloading = false
            report("error", ["message": error.localizedDescription])
            let alert = NSAlert()
            alert.alertStyle = .warning
            alert.messageText = t("Could not finish installing v{version} automatically.", ["version": version])
            alert.informativeText = error.localizedDescription + " " + t("You can still download it yourself.")
            alert.addButton(withTitle: t("Download it yourself"))
            alert.addButton(withTitle: t("Cancel"))
            if alert.runModal() == .alertFirstButtonReturn {
                NSWorkspace.shared.open(fallbackURL)
            }
        }
    }

    /// Checks the SHA-256, unzips, and makes sure the new app's signature is intact. Returns the new .app.
    private nonisolated static func checkAndUnpack(_ zipFile: URL, expectedSHA256: String?, into workFolder: URL) throws -> URL {
        if let expected = expectedSHA256, !expected.isEmpty {
            let data = try Data(contentsOf: zipFile, options: .mappedIfSafe)
            let actual = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            guard actual.caseInsensitiveCompare(expected) == .orderedSame else {
                throw UpdateError(t("The download was damaged."))
            }
        }
        let unpackFolder = workFolder.appendingPathComponent("unpacked", isDirectory: true)
        try runTool("/usr/bin/ditto", ["-xk", zipFile.path, unpackFolder.path])
        let entries = try FileManager.default.contentsOfDirectory(atPath: unpackFolder.path)
        guard let appName = entries.first(where: { $0.hasSuffix(".app") }) else {
            throw UpdateError(t("The download was damaged."))
        }
        let newBundle = unpackFolder.appendingPathComponent(appName)
        try runTool("/usr/bin/codesign", ["--verify", "--deep", "--strict", newBundle.path])
        return newBundle
    }

    private nonisolated static func runTool(_ toolPath: String, _ arguments: [String]) throws {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: toolPath)
        process.arguments = arguments
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            throw UpdateError("\((toolPath as NSString).lastPathComponent) failed (\(process.terminationStatus)).")
        }
    }

    /// A tiny shell script waits for this app to quit, swaps the new .app in, and opens it.
    /// The paths are passed as arguments, never pasted into the script text.
    private static let swapScript = """
    app_process_id="$1"; target_bundle="$2"; new_bundle="$3"; work_folder="$4"
    tries=0
    while kill -0 "$app_process_id" 2>/dev/null && [ "$tries" -lt 150 ]; do sleep 0.2; tries=$((tries + 1)); done
    backup_bundle="$target_bundle.lcpc-backup"
    rm -rf "$backup_bundle"
    if [ -e "$target_bundle" ]; then mv "$target_bundle" "$backup_bundle" || exit 1; fi
    if mv "$new_bundle" "$target_bundle"; then
      rm -rf "$backup_bundle"
      xattr -dr com.apple.quarantine "$target_bundle" 2>/dev/null
      open -n "$target_bundle"
    elif [ -e "$backup_bundle" ]; then
      mv "$backup_bundle" "$target_bundle"
      open -n "$target_bundle"
    fi
    rm -rf "$work_folder"
    """

    private func startSwapAndQuit(newBundle: URL, workFolder: URL) throws {
        var targetBundle = Bundle.main.bundleURL
        if !FileManager.default.isWritableFile(atPath: targetBundle.deletingLastPathComponent().path) {
            // No permission to write next to the app: install into the person's own Applications folder.
            let personalApps = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications")
            try FileManager.default.createDirectory(at: personalApps, withIntermediateDirectories: true)
            targetBundle = personalApps.appendingPathComponent(targetBundle.lastPathComponent)
        }
        let scriptFile = workFolder.appendingPathComponent("swap.sh")
        try Self.swapScript.write(to: scriptFile, atomically: true, encoding: .utf8)

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.arguments = [
            scriptFile.path,
            String(ProcessInfo.processInfo.processIdentifier),
            targetBundle.path,
            newBundle.path,
            workFolder.path,
        ]
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
        NSApp.terminate(nil)
    }

    private func showMessage(_ message: String, detail: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.informativeText = detail
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }
}
