/*
 * What it does: Shows the app's own words in the language of the device, on phones, TVs and watches.
 * Branch: main
 * Connects to: native/translations.json, prototype/i18n/, native/ios/Shared/Translations.swift
 */
package app.learncreateplaychat.app

import android.content.Context
import android.os.LocaleList
import org.json.JSONObject

private object Translations {
    private val languages = setOf("en", "ar", "es", "fr", "hi", "pt", "zh")
    private var loadedLanguage = "en"
    private var words = emptyMap<String, String>()

    @Synchronized
    fun find(context: Context, source: String): String {
        val language = deviceLanguage()
        // The person can change the device language while the app is open.
        if (language != loadedLanguage) {
            words = if (language == "en") emptyMap() else load(context, language)
            loadedLanguage = language
        }
        return words[source] ?: source
    }

    private fun deviceLanguage(): String {
        val wanted = LocaleList.getDefault()
        return (0 until wanted.size()).map { wanted[it].language }.firstOrNull { it in languages } ?: "en"
    }

    private fun load(context: Context, language: String): Map<String, String> {
        val found = mutableMapOf<String, String>()
        // Only the watch app carries the website's words, for lessons and answers from the site.
        read(context, "$language.json")?.let { site -> for (source in site.keys()) found[source] = site.getString(source) }
        read(context, "translations.json")?.let { app ->
            for (source in app.keys()) found[source] = app.getJSONObject(source).getString(language)
        }
        return found
    }

    private fun read(context: Context, name: String): JSONObject? = runCatching {
        JSONObject(context.assets.open(name).bufferedReader().use { it.readText() })
    }.getOrNull()
}

/** Translates English words, and fills in places like `{version}`. Unknown words stay in English. */
internal fun Context.t(source: String, vararg fields: Pair<String, Any>): String =
    fields.fold(Translations.find(this, source)) { text, (name, value) -> text.replace("{$name}", value.toString()) }
