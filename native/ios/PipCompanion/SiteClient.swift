/*
 * What it does: Talks to the site for the watch and TV screens: session, sign-in, and "Who is here now".
 * Branch: main
 * Connects to: ../Shared/AppLinks.swift, SiteScreens.swift, community/server.py
 */
import Foundation

struct SiteError: LocalizedError, Decodable {
    let error: String
    /// The number of the site's answer, for example 404.
    var status: Int?
    /// A busy site usually recovers, so it is worth trying again.
    var isPassing: Bool { status == 408 || (status ?? 0) >= 500 }
    var errorDescription: String? { t(error) }
}

struct Session: Decodable {
    let name: String
    let account: Bool
}

struct Device: Decodable {
    let os: String

    /// The same names that the site shows (see pillars/shared/device-badge.js).
    var label: String {
        ["windows": "Windows", "macos": "macOS", "linux": "Linux", "ios": "iOS", "android": "Android",
         "watchos": "Apple Watch", "tvos": "Apple TV", "wearos": "Wear OS", "cli": "CLI"][os] ?? t("Device")
    }
}

struct Place: Decodable {
    let section: String
    let device: Device?
    let isYou: Bool

    var label: String {
        let names = ["home": "Town Square", "sessions": "Explore", "community": "Room Hub",
                     "commons": "3D Commons", "account": "Account", "music": "Listening Room"]
        return [t(names[section] ?? section.capitalized), device?.label].compactMap { $0 }.joined(separator: " · ")
    }
}

struct Visitor: Decodable, Identifiable {
    let id: String
    let label: String
    let logo: String
    let isYou: Bool
    let locations: [Place]
}

struct Roster: Decodable {
    let total: Int
    let visitors: [Visitor]
}

struct DeviceSignIn: Decodable {
    let state: String
    let userCode: String
    let interval: Int
    let expiresIn: Int
}

private struct SignInProgress: Decodable {
    let pending: Bool
    let interval: Int?
}

@MainActor
final class SiteClient: ObservableObject {
    @Published var session: Session?
    @Published var roster: Roster?
    @Published var signIn: DeviceSignIn?
    @Published var message: String?

    /// The page name that "Who is here now" shows for this device.
    var section = "home"
    /// How this person chose to appear: auto, anonymous, guest or account.
    var privacyMode: String {
        get { UserDefaults.standard.string(forKey: "privacyMode") ?? "auto" }
        set { UserDefaults.standard.set(newValue, forKey: "privacyMode") }
    }

    // The site uses these numbers to ignore messages that arrive late (see community/people.py).
    private var visit = 0
    private var revision = 0
    private let checkInSeconds = 10

    #if os(tvOS)
    private let deviceName = "tvos"
    #else
    private let deviceName = "watchos"
    #endif

    // MARK: Requests

    private func makeRequest(_ path: String, query: [String: String] = [:], body: [String: Any]? = nil) throws -> URLRequest {
        var address = URLComponents(url: AppLinks.siteBaseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { address.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var request = URLRequest(url: address.url!, timeoutInterval: 20)
        if let body {
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("1", forHTTPHeaderField: "X-LCPC-Request")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        return request
    }

    func load<Answer: Decodable>(_ path: String, query: [String: String] = [:], body: [String: Any]? = nil) async throws -> Answer {
        let (data, response) = try await URLSession.shared.data(for: makeRequest(path, query: query, body: body))
        let status = (response as? HTTPURLResponse)?.statusCode
        guard status == 200 else {
            var problem = (try? JSONDecoder().decode(SiteError.self, from: data))
                ?? SiteError(error: "The site is unavailable. Try again.")
            problem.status = status
            throw problem
        }
        return try JSONDecoder().decode(Answer.self, from: data)
    }

    /// Everyone starts as a guest. The site's cookie is kept, so a signed-in device stays signed in.
    func startSession() async throws {
        session = try await load("api/session", body: [:])
    }

    // MARK: Who is here now

    /// Checks in until the task is cancelled, which happens when the app closes.
    func stayPresent() async {
        visit = Int(Date().timeIntervalSince1970 * 1_000_000)
        while !Task.isCancelled {
            await checkIn()
            try? await Task.sleep(for: .seconds(checkInSeconds))
        }
    }

    func checkIn() async {
        do {
            if session == nil { try await startSession() }
            guard !Task.isCancelled else { return }
            revision += 1
            roster = try await load("api/presence", body: [
                "section": section, "visit": visit, "revision": revision, "privacyMode": privacyMode,
                "device": ["visible": true, "os": deviceName, "browser": "native-app"],
            ])
            message = nil
        } catch is CancellationError {
            return
        } catch let error as URLError where error.code == .cancelled {
            return
        } catch {
            // The session may have ended on the site, so ask for it again next time.
            session = nil
            message = error.localizedDescription
        }
    }

    /// Asks the system for a little time, so the site hears that this device left.
    func leave() {
        guard session != nil else { return }
        revision += 1
        guard let request = try? makeRequest("api/presence", body: [
            "section": section, "leave": true, "visit": visit, "revision": revision,
        ]) else { return }
        ProcessInfo.processInfo.performExpiringActivity(withReason: "Leave the site") { expired in
            guard !expired else { return }
            let answered = DispatchSemaphore(value: 0)
            URLSession.shared.dataTask(with: request) { _, _, _ in answered.signal() }.resume()
            _ = answered.wait(timeout: .now() + AppLinks.leavePageSeconds)
        }
    }

    // MARK: Sign-in with a code

    /// Shows a code to type at github.com/login/device on a phone, then waits until GitHub confirms it.
    func signInWithCode() async {
        do {
            if session == nil { try await startSession() }
            let start: DeviceSignIn = try await load("api/account/device/start", body: [:])
            signIn = start
            defer { signIn = nil }
            message = nil
            var wait = start.interval
            let deadline = Date().addingTimeInterval(TimeInterval(start.expiresIn))
            while Date() < deadline {
                try await Task.sleep(for: .seconds(wait))
                let progress: SignInProgress
                // The code is still good after a short connection problem, so keep waiting.
                do {
                    progress = try await load("api/account/device/poll", body: ["state": start.state, "app": true])
                } catch let problem as URLError where problem.code != .cancelled {
                    continue
                } catch let problem as SiteError where problem.isPassing {
                    continue
                }
                if !progress.pending {
                    try await startSession()
                    await checkIn()
                    return
                }
                wait = max(progress.interval ?? start.interval, 1)
            }
            message = t("That code expired. Try again.")
        } catch is CancellationError {
            return
        } catch let error as URLError where error.code == .cancelled {
            return
        } catch {
            message = error.localizedDescription
        }
    }

    func signOut() async {
        do {
            let _: [String: String] = try await load("api/account/logout", body: [:])
            try await startSession()
            await checkIn()
        } catch {
            message = error.localizedDescription
        }
    }
}
