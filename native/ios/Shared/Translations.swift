/*
 * What it does: Shows the app's own words in the language of the device.
 * Branch: main
 * Connects to: native/translations.json, prototype/i18n/, every Swift file with words on screen
 */
import Foundation

private enum Translations {
    /// The apps only support the languages in native/ios/Languages, and Apple picks the best match.
    static let words: [String: String] = {
        let language = String((Bundle.main.preferredLocalizations.first ?? "en").prefix(2))
        guard language != "en" else { return [:] }
        // The watch and TV apps also carry the website's words, for lessons and answers from the site.
        let siteWords = read([String: String].self, from: language) ?? [:]
        let appWords = read([String: [String: String]].self, from: "translations") ?? [:]
        return siteWords.merging(appWords.compactMapValues { $0[language] }) { _, appWord in appWord }
    }()

    private static func read<Words: Decodable>(_ type: Words.Type, from name: String) -> Words? {
        guard let file = Bundle.main.url(forResource: name, withExtension: "json"),
              let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}

/// Translates English words, and fills in places like `{version}`. Unknown words stay in English.
func t(_ source: String, _ fields: [String: String] = [:]) -> String {
    fields.reduce(Translations.words[source] ?? source) { text, field in
        text.replacingOccurrences(of: "{\(field.key)}", with: field.value)
    }
}
