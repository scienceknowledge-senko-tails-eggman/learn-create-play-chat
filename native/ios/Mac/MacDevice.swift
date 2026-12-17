import Foundation

/// What kind of Mac this is, in the same shape the Electron app sent to the site.
struct MacDevice {
    /// "arm64" or "x64", matching the names used for release files.
    let processorArchitecture: String
    /// Short model name like "MacBook Air", never the exact serial-like identifier.
    let modelName: String

    static var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0.0"
    }

    static func current() -> MacDevice {
        #if arch(arm64)
        let architecture = "arm64"
        #else
        // An Intel build running on Apple silicon through Rosetta still reports the real chip.
        let architecture = runsUnderRosetta() ? "arm64" : "x64"
        #endif
        return MacDevice(processorArchitecture: architecture, modelName: simpleModelName(readHardwareModel()))
    }

    var siteDeviceInfo: [String: String] {
        [
            "os": "macos",
            "arch": processorArchitecture == "arm64" ? "apple-silicon" : "intel",
            "manufacturer": "Apple",
            "model": modelName,
        ]
    }

    private static func readHardwareModel() -> String {
        var size = 0
        guard sysctlbyname("hw.model", nil, &size, nil, 0) == 0, size > 0 else { return "" }
        var bytes = [CChar](repeating: 0, count: size)
        guard sysctlbyname("hw.model", &bytes, &size, nil, 0) == 0 else { return "" }
        return String(cString: bytes)
    }

    private static func runsUnderRosetta() -> Bool {
        var translated: Int32 = 0
        var size = MemoryLayout<Int32>.size
        return sysctlbyname("sysctl.proc_translated", &translated, &size, nil, 0) == 0 && translated == 1
    }

    /// Same mapping as `simplifyMacModel` in the Electron app.
    static func simpleModelName(_ rawModel: String) -> String {
        let model = rawModel.lowercased()
        if model.hasPrefix("macbookpro") { return "MacBook Pro" }
        if model.hasPrefix("macbookair") { return "MacBook Air" }
        if model.hasPrefix("macbook") { return "MacBook" }
        if model.hasPrefix("macmini") { return "Mac mini" }
        if model.hasPrefix("macstudio") { return "Mac Studio" }
        if model.hasPrefix("imac") { return "iMac" }
        if model.hasPrefix("macpro") { return "Mac Pro" }
        return "Mac"
    }
}
