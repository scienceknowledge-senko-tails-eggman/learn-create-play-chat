import SwiftUI

private struct ShareSheet: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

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

            if updater.isDownloading {
                VStack(spacing: 12) {
                    Text("Downloading & Verifying Update…")
                        .font(.headline)
                    ProgressView(value: updater.downloadProgress, total: 1.0)
                        .progressViewStyle(.linear)
                        .tint(Color(red: 0.376, green: 0.251, blue: 0.682))
                    Text("\(Int(updater.downloadProgress * 100))%")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .padding(24)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
                .shadow(radius: 10)
                .padding(32)
            }
        }
        .onAppear {
            updater.checkForUpdates(manual: false)
        }
        .confirmationDialog(
            updater.availableUpdate.map { "Update Available (v\($0.version))" } ?? "Update Available",
            isPresented: Binding(
                get: { updater.availableUpdate != nil },
                set: { if !$0 { updater.availableUpdate = nil } }
            ),
            titleVisibility: .visible
        ) {
            if let update = updater.availableUpdate {
                if update.installer.primaryInstallURL != nil {
                    Button("Install Now via \(update.installer.displayName)") {
                        updater.installUpdate(update)
                        updater.availableUpdate = nil
                    }
                } else {
                    Button("Download & Open in Installer") {
                        updater.installUpdate(update)
                        updater.availableUpdate = nil
                    }
                }
                if update.installer.autoUpdateSourceURL != nil {
                    Button("Enable Auto-Updates in \(update.installer.displayName)") {
                        updater.openAutoUpdateSource(update)
                        updater.availableUpdate = nil
                    }
                }
                Button("Later", role: .cancel) {
                    updater.availableUpdate = nil
                }
            }
        } message: {
            if let update = updater.availableUpdate {
                if update.installer.primaryInstallURL != nil {
                    Text("v\(update.version) is ready. Tap below to hand off directly to \(update.installer.displayName) to install over the app automatically.")
                } else {
                    Text("v\(update.version) is ready. iOS requires an on-device installer (TrollStore, SideStore, AltStore, or signed OTA) to replace an IPA. We will download and verify SHA-256 in-app so you can open it straight into your installer.")
                }
            }
        }
        .sheet(isPresented: Binding(
            get: { updater.downloadedIPAForShare != nil },
            set: { if !$0 { updater.downloadedIPAForShare = nil } }
        )) {
            if let fileURL = updater.downloadedIPAForShare {
                ShareSheet(activityItems: [fileURL])
            }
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
