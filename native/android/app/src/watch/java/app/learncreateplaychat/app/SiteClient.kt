/*
 * What it does: Talks to the site for the Wear OS screens: session, sign-in, and "Who is here now".
 * Branch: main
 * Connects to: MenuActivity.kt, community/server.py
 */
package app.learncreateplaychat.app

import android.content.Context
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** The site answered with a problem. The status is the answer's number, for example 404. */
class SiteException(message: String, val status: Int) : IOException(message)

/** A lost connection or a busy site usually passes, so it is worth trying again. */
fun isPassingProblem(problem: IOException) =
    problem !is SiteException || problem.status == HttpURLConnection.HTTP_CLIENT_TIMEOUT || problem.status >= 500

/** Every function that asks the site something must run away from the screen's own thread. */
class SiteClient(context: Context) {
    private val preferences = context.getSharedPreferences("site", Context.MODE_PRIVATE)
    private var hasSession = false
    private var visit = 0L
    private var revision = 0L

    /** The page name that "Who is here now" shows for this watch. */
    @Volatile var section = "home"

    /** How this person chose to appear: auto, anonymous, guest or account. */
    var privacyMode: String
        get() = preferences.getString("privacyMode", "auto") ?: "auto"
        set(value) = preferences.edit().putString("privacyMode", value).apply()

    /** Sends a question (no body) or a change (with a body), and returns the site's answer as text. */
    @Synchronized
    fun load(path: String, body: JSONObject? = null): String {
        val connection = URL(BuildConfig.SITE_URL + path).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MILLISECONDS
            connection.readTimeout = TIMEOUT_MILLISECONDS
            preferences.getString("cookie", null)?.let { connection.setRequestProperty("Cookie", it) }
            if (body != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("X-LCPC-Request", "1")
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val succeeded = connection.responseCode == HttpURLConnection.HTTP_OK
            keepCookie(connection.getHeaderField("Set-Cookie"))
            val stream = if (succeeded) connection.inputStream else connection.errorStream
            val answer = stream?.bufferedReader()?.use { it.readText() } ?: ""
            if (succeeded) return answer
            if (connection.responseCode == HttpURLConnection.HTTP_UNAUTHORIZED) hasSession = false
            val reason = runCatching { JSONObject(answer).getString("error") }.getOrNull()
            throw SiteException(reason ?: "The site is unavailable. Try again.", connection.responseCode)
        } finally {
            connection.disconnect()
        }
    }

    /** The site's cookie keeps a signed-in watch signed in. Only its name and value are needed. */
    private fun keepCookie(header: String?) {
        val cookie = header?.substringBefore(';') ?: return
        val isEmpty = cookie.substringAfter('=').isEmpty()
        preferences.edit().putString("cookie", if (isEmpty) null else cookie).apply()
    }

    /** Everyone starts as a guest. Returns the session's name and whether it is an account. */
    fun startSession(): JSONObject {
        val session = JSONObject(load("/api/session", JSONObject()))
        hasSession = true
        return session
    }

    /** Starts a new visit, so the site ignores late messages from the last time the app was open. */
    @Synchronized
    fun startVisit() {
        visit = System.currentTimeMillis() * 1000
    }

    @Synchronized
    fun checkIn(): JSONObject {
        if (!hasSession) startSession()
        revision += 1
        val device = JSONObject().put("visible", true).put("os", "wearos").put("browser", "native-app")
        return JSONObject(load("/api/presence", JSONObject()
            .put("section", section).put("visit", visit).put("revision", revision)
            .put("privacyMode", privacyMode).put("device", device)))
    }

    @Synchronized
    fun leave() {
        if (!hasSession) return
        revision += 1
        load("/api/presence", JSONObject()
            .put("section", section).put("leave", true).put("visit", visit).put("revision", revision))
    }

    fun signOut() {
        load("/api/account/logout", JSONObject())
        hasSession = false
    }

    private companion object {
        const val TIMEOUT_MILLISECONDS = 20_000
    }
}
