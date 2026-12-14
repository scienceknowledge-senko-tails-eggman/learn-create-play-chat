import SwiftUI

struct ContentView: View {
    @StateObject private var updater = UpdateChecker()
    @State private var isOffline = false
    @State private var reloadTrigger = 0

    var body: some View {
        ZStack {
            PlaygroundWebView(
                url: UpdateChecker.siteBaseURL,
                appVersion: updater.currentVersion,
                isOffline: $isOffline,
                reloadTrigger: $reloadTrigger,
                onCheckUpdates: { updater.checkForUpdates(manual: true) }
            )
            .ignoresSafeArea(edges: .bottom)

            if isOffline {
                VStack(spacing: 16) {
                    Text("Unable to reach the playground")
                        .font(.title2.bold())
                        .multilineTextAlignment(.center)
                    Text("Check your internet connection. Learn Create Play Chat syncs live with the main site.")
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                    Button("Try again") {
                        isOffline = false
                        reloadTrigger += 1
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(red: 0.376, green: 0.251, blue: 0.682))
                }
                .padding(28)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(UIColor.systemBackground))
            }
        }
        .onAppear {
            updater.checkForUpdates(manual: false)
        }
        .alert(item: $updater.availableUpdate) { update in
            Alert(
                title: Text("Update Available (v\(update.version))"),
                message: Text("A newer native version of Learn Create Play Chat is ready. Download the updated IPA directly from the main site."),
                primaryButton: .default(Text("Download IPA")) {
                    UIApplication.shared.open(update.downloadURL)
                },
                secondaryButton: .cancel(Text("Later"))
            )
        }
        .alert("Updates", isPresented: Binding(
            get: { updater.statusMessage != nil },
            set: { if !$0 { updater.statusMessage = nil } }
        )) {
            Button("OK", role: .cancel) { updater.statusMessage = nil }
        } message: {
            Text(updater.statusMessage ?? "")
        }
    }
}
