/*
 * What it does: Starts the Apple Watch and Apple TV app: a menu of the site's places, and Pip.
 * Branch: main
 * Connects to: SiteClient.swift, SiteScreens.swift, PipQuiz.swift
 */
import SwiftUI

@main
struct PipCompanion: App {
    var body: some Scene {
        WindowGroup { StartScreen() }
    }
}

/// Apple TV shows the full website when it can. Watches always use the native screens.
private struct StartScreen: View {
    #if os(tvOS)
    @State private var showsWebsite = TelevisionSite.webViewClass != nil

    var body: some View {
        if showsWebsite {
            TelevisionSite { showsWebsite = false }.ignoresSafeArea()
        } else {
            MenuScreen()
        }
    }
    #else
    var body: some View { MenuScreen() }
    #endif
}

struct MenuScreen: View {
    @StateObject private var site = SiteClient()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            List {
                place(t("Votes"), icon: "checkmark.seal", section: "home") { VotesScreen() }
                place(t("Chat"), icon: "bubble.left.and.bubble.right", section: "community") { RoomsScreen() }
                place(t("Lessons"), icon: "book", section: "sessions") { LessonsScreen() }
                place(t("Pip and quizzes"), icon: "star", section: "sessions") { CompanionView() }
                place(t("Who is here now") + " · \(site.roster?.total ?? 0)", icon: "person.2", section: "home") { PeopleScreen() }
                place(t("Account"), icon: "person.crop.circle", section: "account") { AccountScreen() }
            }
            .navigationTitle("Learn Create Play Chat")
        }
        .environmentObject(site)
        // Restarts when the app opens or closes, so a closed app never counts as here.
        .task(id: scenePhase) {
            if scenePhase == .active { await site.stayPresent() }
            if scenePhase == .background { site.leave() }
        }
    }

    private func place(_ label: String, icon: String, section: String, @ViewBuilder screen: @escaping () -> some View) -> some View {
        NavigationLink {
            screen().onAppear {
                site.section = section
                Task { await site.checkIn() }
            }
        } label: {
            Label(label, systemImage: icon)
        }
    }
}

private struct CompanionView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("pipOutfit") private var outfit = 0
    @State private var reply = t("Hi, I’m Pip!")
    @State private var pose = "wave"
    @State private var jump = 0
    @State private var distance: CGFloat = 0
    @State private var height: CGFloat = 0
    private let costumes = ["Scarf", "Crown", "Sprout"]
    #if os(tvOS)
    private let size: CGFloat = 224
    #else
    private let size: CGFloat = 64
    #endif

    var body: some View {
        ScrollView {
            VStack(spacing: size / 8) {
                Button {
                    reply = t("★ High five!")
                    jump += 1
                } label: {
                    Image("watch-pip-\(outfit)-\(pose)")
                        .resizable().interpolation(.none)
                        .frame(width: size, height: size)
                        .offset(x: distance, y: height)
                        .frame(width: size * 2, height: size * 1.35)
                }
                .accessibilityLabel(t("Jump with Pip"))
                .task(id: jump) { await leap() }
                Text(reply).multilineTextAlignment(.center)
                Button(t("Hello!")) {
                    reply = t("Want to play?")
                    pose = "wave"
                }
                Button("\(t("Outfit")) · \(t(costumes[outfit]))") {
                    outfit = (outfit + 1) % costumes.count
                    reply = t("How do I look?")
                    jump += 1
                }
                NavigationLink(t("Play a quiz")) { PipQuiz(outfit: outfit) }
            }
            .padding()
        }
        .background(LinearGradient(colors: [Color(red: 0.12, green: 0.08, blue: 0.27), .indigo],
                                   startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        .foregroundStyle(.white)
    }

    private func leap() async {
        guard jump > 0 else { return }
        guard !reduceMotion else { pose = "cheer"; return }
        let steps = 18
        for tick in 0...steps {
            guard !Task.isCancelled else { return }
            let progress = CGFloat(tick) / CGFloat(steps)
            distance = sin(2 * .pi * progress) * size * 0.42
            height = -sin(.pi * progress) * size * 0.18
            pose = (6...12).contains(tick) ? "cheer" : (tick / 2).isMultiple(of: 2) ? "run" : "step"
            try? await Task.sleep(for: .milliseconds(50))
        }
        pose = "wave"
    }
}
