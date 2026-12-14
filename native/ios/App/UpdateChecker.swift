import Foundation

struct AvailableUpdate: Identifiable {
    let id = UUID()
    let version: String
    let downloadURL: URL
    let altStoreURL: URL
}

private struct ReleaseManifestResponse: Decodable {
    let version: String
    let platforms: [String: PlatformManifest]?
}

private struct PlatformManifest: Decodable {
    let assets: [AssetManifest]
}

private struct AssetManifest: Decodable {
    let arch: String
    let kind: String?
    let primary: Bool?
    let downloadUrl: String
}

@MainActor
final class UpdateChecker: ObservableObject {
    static let siteBaseURL = URL(string: "https://learn-create-play-chat.vercel.app")!
    static let releasesAPIURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/latest")!
    static let altStoreSourceURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/altstore.json")!

    @Published var availableUpdate: AvailableUpdate?
    @Published var statusMessage: String?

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
                    if manual { statusMessage = "You are up to date (v\(currentVersion))." }
                    return
                }
                let iosAssets = manifest.platforms?["ios"]?.assets ?? []
                let ipaAsset = iosAssets.first(where: { $0.primary == true })
                    ?? iosAssets.first(where: { $0.arch == "arm64" })
                    ?? iosAssets.first
                let downloadURL: URL
                if let path = ipaAsset?.downloadUrl,
                   let resolved = URL(string: path, relativeTo: Self.siteBaseURL)?.absoluteURL {
                    downloadURL = resolved
                } else {
                    downloadURL = Self.siteBaseURL.appendingPathComponent("downloads.html")
                }
                availableUpdate = AvailableUpdate(
                    version: manifest.version,
                    downloadURL: downloadURL,
                    altStoreURL: Self.altStoreSourceURL
                )
            } catch {
                if manual {
                    statusMessage = "Could not check for updates right now."
                }
            }
        }
    }

    static func compareSemver(_ left: String, _ right: String) -> Int {
        func parse(_ raw: String) -> [Int] {
            raw.trimmingCharacters(in: CharacterSet(charactersIn: "vV"))
                .split(separator: "-").first
                .map { $0.split(separator: ".").map { Int($0) ?? 0 } } ?? [0, 0, 0]
        }
        let a = parse(left)
        let b = parse(right)
        for index in 0..<3 {
            let av = index < a.count ? a[index] : 0
            let bv = index < b.count ? b[index] : 0
            if av != bv { return av > bv ? 1 : -1 }
        }
        return 0
    }
}
