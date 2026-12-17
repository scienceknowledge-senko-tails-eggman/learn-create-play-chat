import CryptoKit
import Foundation
import UIKit

enum IOSDirectInstaller {
    case appleOTA(URL)
    case trollStore(URL)
    case sideStore(installURL: URL, sourceURL: URL)
    case altStore(installURL: URL, sourceURL: URL)
    case feather(URL)
    case inAppShare

    var displayName: String {
        switch self {
        case .appleOTA: return "iOS Installer"
        case .trollStore: return "TrollStore"
        case .sideStore: return "SideStore"
        case .altStore: return "AltStore"
        case .feather: return "Feather"
        case .inAppShare: return "Open Installer"
        }
    }

    var primaryInstallURL: URL? {
        switch self {
        case .appleOTA(let url), .trollStore(let url), .feather(let url):
            return url
        case .sideStore(let installURL, _), .altStore(let installURL, _):
            return installURL
        case .inAppShare:
            return nil
        }
    }

    var autoUpdateSourceURL: URL? {
        switch self {
        case .sideStore(_, let sourceURL), .altStore(_, let sourceURL):
            return sourceURL
        default:
            return nil
        }
    }
}

struct AvailableUpdate: Identifiable {
    let id = UUID()
    let version: String
    let fileName: String
    let downloadURL: URL
    let expectedSHA256: String?
    let altStoreURL: URL
    let installer: IOSDirectInstaller
}

private struct ReleaseManifestResponse: Decodable {
    let version: String
    let signedIpa: Bool?
    let otaManifestUrl: String?
    let altStoreSourceUrl: String?
    let platforms: [String: PlatformManifest]?
}

private struct PlatformManifest: Decodable {
    let assets: [AssetManifest]
}

private struct AssetManifest: Decodable {
    let name: String
    let arch: String
    let kind: String?
    let primary: Bool?
    let sha256: String?
    let downloadUrl: String
}

private final class DownloadProgressDelegate: NSObject, URLSessionDownloadDelegate {
    private let onProgress: @Sendable (Double) -> Void
    private var continuation: CheckedContinuation<URL, Error>?

    init(onProgress: @escaping @Sendable (Double) -> Void) {
        self.onProgress = onProgress
    }

    func download(from url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let config = URLSessionConfiguration.ephemeral
            config.timeoutIntervalForRequest = 30
            config.timeoutIntervalForResource = 300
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
        let ratio = min(1.0, max(0.0, Double(totalBytesWritten) / Double(totalBytesExpectedToWrite)))
        onProgress(ratio)
    }

    func urlSession(
        _ session: URLSession,
        downloadTask: URLSessionDownloadTask,
        didFinishDownloadingTo location: URL
    ) {
        defer { session.finishTasksAndInvalidate() }
        guard let http = downloadTask.response as? HTTPURLResponse,
              (200...299).contains(http.statusCode),
              let finalURL = http.url,
              UpdateChecker.isTrustedDownloadURL(finalURL) else {
            continuation?.resume(throwing: URLError(.badServerResponse))
            continuation = nil
            return
        }
        let tempCopy = FileManager.default.temporaryDirectory
            .appendingPathComponent("lcpc-\(UUID().uuidString).ipa")
        do {
            if FileManager.default.fileExists(atPath: tempCopy.path) {
                try FileManager.default.removeItem(at: tempCopy)
            }
            try FileManager.default.copyItem(at: location, to: tempCopy)
            continuation?.resume(returning: tempCopy)
        } catch {
            continuation?.resume(throwing: error)
        }
        continuation = nil
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error else { return }
        session.finishTasksAndInvalidate()
        continuation?.resume(throwing: error)
        continuation = nil
    }
}

@MainActor
final class UpdateChecker: ObservableObject {
    static let siteBaseURL = URL(string: "https://learn-create-play-chat.vercel.app")!
    static let releasesAPIURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/latest")!
    static let altStoreSourceURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/altstore.json")!
    static let otaManifestURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/ios-manifest.plist")!

    @Published var availableUpdate: AvailableUpdate?
    @Published var statusMessage: String?
    @Published var isDownloading = false
    @Published var downloadProgress: Double = 0
    @Published var downloadedIPAForShare: URL?

    var currentVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
    }

    func checkForUpdates(manual: Bool = false) {
        Task {
            do {
                var request = URLRequest(url: Self.releasesAPIURL)
                request.setValue("application/json", forHTTPHeaderField: "Accept")
                request.timeoutInterval = 12
                let (data, response) = try await URLSession.shared.data(for: request)
                guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                    if manual { statusMessage = "Could not check for updates right now." }
                    return
                }
                let manifest = try JSONDecoder().decode(ReleaseManifestResponse.self, from: data)
                guard Self.compareSemver(manifest.version, currentVersion) > 0 else {
                    if manual {
                        statusMessage = "You are up to date (v\(currentVersion)). Site features and content stay synced automatically."
                    }
                    return
                }
                let iosAssets = manifest.platforms?["ios"]?.assets ?? []
                let ipaAsset = iosAssets.first(where: { $0.kind == "ipa" || $0.primary == true })
                    ?? iosAssets.first(where: { $0.arch == "arm64" })
                    ?? iosAssets.first

                let downloadURL: URL
                if let path = ipaAsset?.downloadUrl,
                   let resolved = URL(string: path, relativeTo: Self.siteBaseURL)?.absoluteURL {
                    downloadURL = resolved
                } else {
                    downloadURL = Self.siteBaseURL.appendingPathComponent("downloads.html")
                }

                let altStoreURL: URL
                if let path = manifest.altStoreSourceUrl,
                   let resolved = URL(string: path, relativeTo: Self.siteBaseURL)?.absoluteURL {
                    altStoreURL = resolved
                } else {
                    altStoreURL = Self.altStoreSourceURL
                }

                let otaURL: URL
                if let path = manifest.otaManifestUrl,
                   let resolved = URL(string: path, relativeTo: Self.siteBaseURL)?.absoluteURL {
                    otaURL = resolved
                } else {
                    otaURL = Self.otaManifestURL
                }

                let installer = Self.detectBestInstaller(
                    ipaURL: downloadURL,
                    altStoreSourceURL: altStoreURL,
                    otaManifestURL: otaURL,
                    signedIpa: manifest.signedIpa == true
                )

                availableUpdate = AvailableUpdate(
                    version: manifest.version,
                    fileName: ipaAsset?.name ?? "LearnCreatePlayChat-ios-arm64.ipa",
                    downloadURL: downloadURL,
                    expectedSHA256: ipaAsset?.sha256,
                    altStoreURL: altStoreURL,
                    installer: installer
                )
            } catch {
                if manual {
                    statusMessage = "Could not check for updates right now."
                }
            }
        }
    }

    func installUpdate(_ update: AvailableUpdate) {
        if let directURL = update.installer.primaryInstallURL {
            UIApplication.shared.open(directURL)
            return
        }
        downloadAndVerifyInApp(update)
    }

    func openAutoUpdateSource(_ update: AvailableUpdate) {
        if let sourceDeepLink = update.installer.autoUpdateSourceURL {
            UIApplication.shared.open(sourceDeepLink)
        }
    }

    private func downloadAndVerifyInApp(_ update: AvailableUpdate) {
        guard !isDownloading, Self.isTrustedDownloadURL(update.downloadURL) else { return }
        isDownloading = true
        downloadProgress = 0

        Task {
            do {
                let delegate = DownloadProgressDelegate { progress in
                    Task { @MainActor [weak self] in
                        self?.downloadProgress = progress
                    }
                }
                let tempFile = try await delegate.download(from: update.downloadURL)

                if let expected = update.expectedSHA256, !expected.isEmpty {
                    let data = try Data(contentsOf: tempFile, options: .mappedIfSafe)
                    let actual = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
                    guard actual.caseInsensitiveCompare(expected) == .orderedSame else {
                        try? FileManager.default.removeItem(at: tempFile)
                        throw NSError(domain: "UpdateChecker", code: 1, userInfo: [
                            NSLocalizedDescriptionKey: "SHA-256 verification failed for the downloaded IPA."
                        ])
                    }
                }

                let safeName = update.fileName.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
                let namedFile = FileManager.default.temporaryDirectory.appendingPathComponent(safeName)
                if FileManager.default.fileExists(atPath: namedFile.path) {
                    try? FileManager.default.removeItem(at: namedFile)
                }
                try FileManager.default.moveItem(at: tempFile, to: namedFile)

                isDownloading = false
                downloadProgress = 1.0
                downloadedIPAForShare = namedFile
            } catch {
                isDownloading = false
                statusMessage = "Could not download the update right now. Try again shortly."
            }
        }
    }

    private static func encodedQueryValue(_ url: URL) -> String {
        url.absoluteString.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? url.absoluteString
    }

    static func detectBestInstaller(
        ipaURL: URL,
        altStoreSourceURL: URL,
        otaManifestURL: URL,
        signedIpa: Bool
    ) -> IOSDirectInstaller {
        let app = UIApplication.shared
        let encodedIpa = encodedQueryValue(ipaURL)
        let encodedSource = encodedQueryValue(altStoreSourceURL)

        if signedIpa,
           let otaLink = URL(string: "itms-services://?action=download-manifest&url=\(encodedQueryValue(otaManifestURL))") {
            return .appleOTA(otaLink)
        }

        if let probe = URL(string: "apple-magnifier://"), app.canOpenURL(probe),
           let installURL = URL(string: "apple-magnifier://install?url=\(encodedIpa)") {
            return .trollStore(installURL)
        }

        if let probe = URL(string: "sidestore://"), app.canOpenURL(probe),
           let installURL = URL(string: "sidestore://install?url=\(encodedIpa)"),
           let sourceURL = URL(string: "sidestore://source?url=\(encodedSource)") {
            return .sideStore(installURL: installURL, sourceURL: sourceURL)
        }

        if let probe = URL(string: "altstore://"), app.canOpenURL(probe),
           let installURL = URL(string: "altstore://install?url=\(encodedIpa)"),
           let sourceURL = URL(string: "altstore://source?url=\(encodedSource)") {
            return .altStore(installURL: installURL, sourceURL: sourceURL)
        }

        if let probe = URL(string: "feather://"), app.canOpenURL(probe),
           let installURL = URL(string: "feather://install?url=\(encodedIpa)") {
            return .feather(installURL)
        }

        return .inAppShare
    }

    nonisolated static func isTrustedDownloadURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else {
            return false
        }
        return host == "learn-create-play-chat.vercel.app"
            || host == "github.com"
            || host == "objects.githubusercontent.com"
            || host == "release-assets.githubusercontent.com"
            || host.hasSuffix(".githubusercontent.com")
    }

    static func compareSemver(_ left: String, _ right: String) -> Int {
        func parse(_ raw: String) -> [Int] {
            raw.trimmingCharacters(in: CharacterSet(charactersIn: "vV"))
                .split(separator: "-").first
                .map { $0.split(separator: ".").map { Int($0) ?? 0 } } ?? [0, 0, 0]
        }
        let leftParts = parse(left)
        let rightParts = parse(right)
        for index in 0..<3 {
            let leftNumber = index < leftParts.count ? leftParts[index] : 0
            let rightNumber = index < rightParts.count ? rightParts[index] : 0
            if leftNumber != rightNumber { return leftNumber > rightNumber ? 1 : -1 }
        }
        return 0
    }
}
