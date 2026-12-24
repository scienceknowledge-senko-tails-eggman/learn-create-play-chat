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

            if isOffline {
                VStack(spacing: 16) {
                    Text(t("Unable to reach the site"))
                        .font(.title2.bold())
                        .multilineTextAlignment(.center)
                    Text(t("Check your internet connection and try again."))
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                    Button(t("Try again")) {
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
                    Text(t("Downloading and checking the update…"))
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
            updater.availableUpdate.map { t("Update available (v{version})", ["version": $0.version]) } ?? t("Updates"),
            isPresented: Binding(
                get: { updater.availableUpdate != nil },
                set: { if !$0 { updater.availableUpdate = nil } }
            ),
            titleVisibility: .visible
        ) {
            if let update = updater.availableUpdate {
                if update.installer.primaryInstallURL != nil {
                    Button(t("Install with {installer}", ["installer": update.installer.displayName])) {
                        updater.installUpdate(update)
                        updater.availableUpdate = nil
                    }
                } else {
                    Button(t("Download and open in an installer")) {
                        updater.installUpdate(update)
                        updater.availableUpdate = nil
                    }
                }
                if update.installer.autoUpdateSourceURL != nil {
                    Button(t("Turn on automatic updates in {installer}", ["installer": update.installer.displayName])) {
                        updater.openAutoUpdateSource(update)
                        updater.availableUpdate = nil
                    }
                }
                Button(t("Later"), role: .cancel) {
                    updater.availableUpdate = nil
                }
            }
        } message: {
            if let update = updater.availableUpdate {
                if update.installer.primaryInstallURL != nil {
                    Text(t("{installer} will install the update over this app.", ["installer": update.installer.displayName]))
                } else {
                    Text(t("The app downloads and checks the update. Then you open it in TrollStore, SideStore or AltStore."))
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
        .alert(t("Updates"), isPresented: Binding(
            get: { updater.statusMessage != nil },
            set: { if !$0 { updater.statusMessage = nil } }
        )) {
            Button(t("OK"), role: .cancel) { updater.statusMessage = nil }
        } message: {
            Text(updater.statusMessage ?? "")
        }
    }
}
