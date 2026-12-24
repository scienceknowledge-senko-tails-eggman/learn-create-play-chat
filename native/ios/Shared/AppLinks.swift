import Foundation

/// Rules that both the iPhone/iPad app and the Mac app use, so they always agree.
enum AppLinks {
    static let siteBaseURL = URL(string: "https://learn-create-play-chat.vercel.app")!
    static let releasesAPIURL = URL(string: "https://learn-create-play-chat.vercel.app/downloads/latest")!

    /// Tells the site this device is leaving, and finishes once the site has answered (see presence.js).
    static let leavePageScript = "await window.lcpcLeavePage?.()"
    /// Longest wait for that answer, so a slow connection never keeps the app open.
    static let leavePageSeconds = 2.0

    /// GitHub sign-in pages stay inside the app so the sign-in cookie lands in the app.
    private static let trustedSignInHosts: Set<String> = ["github.com", "api.github.com"]

    /// True for pages that stay inside the app. Everything else opens in the person's browser.
    static func opensInApp(_ target: URL, siteHost: String) -> Bool {
        guard let host = target.host?.lowercased() else { return false }
        if host == siteHost { return true }
        if target.scheme == "https", trustedSignInHosts.contains(host) {
            let path = target.path
            return path.hasPrefix("/login") || path.hasPrefix("/sessions") || path.hasPrefix("/session")
        }
        return false
    }

    /// Updates may only come from the site or from GitHub release storage, over HTTPS.
    static func isTrustedDownloadURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else {
            return false
        }
        return host == "learn-create-play-chat.vercel.app"
            || host == "github.com"
            || host == "objects.githubusercontent.com"
            || host == "release-assets.githubusercontent.com"
            || host.hasSuffix(".githubusercontent.com")
    }

    /// Compares "1.2.3" style versions. Returns 1 if left is newer, -1 if right is newer, 0 if equal.
    static func compareVersions(_ left: String, _ right: String) -> Int {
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
