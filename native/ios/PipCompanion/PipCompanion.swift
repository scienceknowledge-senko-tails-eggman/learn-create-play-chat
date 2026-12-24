/*
 * What it does: Gives Apple Watch and Apple TV a silent, tap or remote controlled Pip.
 * Branch: main
 * Connects to: ../Shared/AppLinks.swift and the site's lessons.json
 */
import SwiftUI

@main
struct PipCompanion: App {
    var body: some Scene {
        WindowGroup { CompanionView() }
    }
}

private struct CompanionView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("pipOutfit") private var outfit = 0
    @State private var reply = "Hi, I’m Pip!"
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
        NavigationStack {
            ScrollView {
                VStack(spacing: size / 8) {
                    Button {
                        reply = "★ High five!"
                        jump += 1
                    } label: {
                        Image("watch-pip-\(outfit)-\(pose)")
                            .resizable().interpolation(.none)
                            .frame(width: size, height: size)
                            .offset(x: distance, y: height)
                            .frame(width: size * 2, height: size * 1.35)
                    }
                    .accessibilityLabel("Jump with Pip")
                    .task(id: jump) { await leap() }
                    Text(reply).multilineTextAlignment(.center)
                    Button("Hello!") {
                        reply = "Want to play?"
                        pose = "wave"
                    }
                    Button("Outfit · \(costumes[outfit])") {
                        outfit = (outfit + 1) % costumes.count
                        reply = "How do I look?"
                        jump += 1
                    }
                    NavigationLink("Play a quiz") { PipQuiz(outfit: outfit) }
                }
                .padding()
            }
            .background(LinearGradient(colors: [Color(red: 0.12, green: 0.08, blue: 0.27), .indigo],
                                       startPoint: .top, endPoint: .bottom).ignoresSafeArea())
            .foregroundStyle(.white)
        }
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
