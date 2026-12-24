package app.learncreateplaychat.app

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

class AppUpdater(
    private val activity: Activity,
    private val requestInstallPermission: (Intent) -> Unit
) {

    private val executor = Executors.newSingleThreadExecutor()
    @Volatile
    private var pendingApkFile: File? = null

    fun preferredArch(): String {
        val abis = Build.SUPPORTED_ABIS ?: emptyArray()
        if (abis.any { it.equals("x86_64", ignoreCase = true) } &&
            abis.none { it.equals("arm64-v8a", ignoreCase = true) }
        ) {
            return "x64"
        }
        return "arm64"
    }

    fun resumePendingInstall() {
        val apkFile = pendingApkFile ?: return
        if (!apkFile.exists()) {
            pendingApkFile = null
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.packageManager.canRequestPackageInstalls()) {
            pendingApkFile = null
            commitPackageInstallerSession(apkFile)
        }
    }

    fun checkForUpdates(manual: Boolean = false) {
        executor.execute {
            try {
                val manifest = fetchJson(BuildConfig.RELEASES_API_URL)
                val latestVersion = manifest.optString("version", "")
                if (latestVersion.isBlank() || compareSemver(latestVersion, BuildConfig.VERSION_NAME) <= 0) {
                    if (manual) {
                        activity.runOnUiThread {
                            Toast.makeText(
                                activity,
                                activity.t("You are up to date (v{version}).", "version" to BuildConfig.VERSION_NAME),
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                    return@execute
                }

                val androidSection = manifest.optJSONObject("platforms")?.optJSONObject("android")
                val assets = androidSection?.optJSONArray("assets") ?: return@execute
                val arch = preferredArch()
                var chosen: JSONObject? = null
                for (i in 0 until assets.length()) {
                    val item = assets.optJSONObject(i) ?: continue
                    if (item.optString("arch") == arch) {
                        chosen = item
                        break
                    }
                    if (chosen == null) chosen = item
                }
                val asset = chosen ?: return@execute
                val downloadPath = asset.optString("downloadUrl", "")
                if (downloadPath.isBlank()) return@execute
                val fullUrl = if (downloadPath.startsWith("http")) {
                    downloadPath
                } else {
                    BuildConfig.SITE_URL.trimEnd('/') + downloadPath
                }
                val expectedSha = asset.optString("sha256", "")
                val fileName = asset.optString("name", "LearnCreatePlayChat-update.apk")

                activity.runOnUiThread {
                    if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                    AlertDialog.Builder(activity)
                        .setTitle(activity.t("Update available (v{version})", "version" to latestVersion))
                        .setMessage(activity.t("Learn Create Play Chat v{version} is ready to install.", "version" to latestVersion))
                        .setPositiveButton(activity.t("Install")) { _, _ ->
                            downloadAndInstall(fullUrl, fileName, expectedSha, latestVersion)
                        }
                        .setNegativeButton(activity.t("Later"), null)
                        .show()
                }
            } catch (_: Exception) {
                if (manual) {
                    activity.runOnUiThread {
                        Toast.makeText(
                            activity,
                            activity.t("Could not check for updates right now."),
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        }
    }

    private fun isTrustedHttpsUrl(url: URL): Boolean {
        if (!url.protocol.equals("https", ignoreCase = true)) return false
        val host = url.host?.lowercase() ?: return false
        val siteHost = runCatching { URL(BuildConfig.SITE_URL).host?.lowercase() }.getOrNull()
        return host == siteHost ||
            host == "github.com" ||
            host == "objects.githubusercontent.com" ||
            host == "release-assets.githubusercontent.com" ||
            host.endsWith(".githubusercontent.com")
    }

    private fun openTrustedConnection(initialUrl: String): HttpURLConnection {
        var current = URL(initialUrl)
        repeat(5) {
            if (!isTrustedHttpsUrl(current)) {
                throw SecurityException("Untrusted update host")
            }
            val conn = (current.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 60_000
                instanceFollowRedirects = false
            }
            val code = conn.responseCode
            if (code in 301..308) {
                val loc = conn.getHeaderField("Location") ?: throw IllegalStateException("Empty redirect")
                conn.disconnect()
                current = URL(current, loc)
            } else {
                return conn
            }
        }
        throw IllegalStateException("Too many redirects")
    }

    private fun downloadAndInstall(
        urlString: String,
        fileName: String,
        expectedSha: String,
        latestVersion: String
    ) {
        val density = activity.resources.displayMetrics.density
        val pad = (20 * density).toInt()
        val statusText = TextView(activity).apply {
            text = activity.t("Downloading v{version}…", "version" to latestVersion)
        }
        val progressBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            max = 100
        }
        val container = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            addView(statusText)
            addView(progressBar)
        }
        val progressDialog = AlertDialog.Builder(activity)
            .setTitle(activity.t("Updates"))
            .setView(container)
            .setCancelable(false)
            .show()

        executor.execute {
            try {
                val updatesDir = File(activity.cacheDir, "updates").apply { mkdirs() }
                val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val targetFile = File(updatesDir, safeName)
                val connection = openTrustedConnection(urlString)
                if (connection.responseCode !in 200..299) {
                    throw IllegalStateException("Download HTTP ${connection.responseCode}")
                }
                val totalLength = connection.contentLengthLong
                val digest = MessageDigest.getInstance("SHA-256")
                var downloaded = 0L
                var lastPct = -1

                connection.inputStream.use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val count = input.read(buffer)
                            if (count <= 0) break
                            output.write(buffer, 0, count)
                            digest.update(buffer, 0, count)
                            downloaded += count
                            if (totalLength > 0) {
                                val pct = ((downloaded * 100) / totalLength).toInt().coerceIn(0, 100)
                                if (pct != lastPct) {
                                    lastPct = pct
                                    activity.runOnUiThread {
                                        progressBar.isIndeterminate = false
                                        progressBar.progress = pct
                                        statusText.text = activity.t("Downloading v{version}…", "version" to latestVersion) + " $pct%"
                                    }
                                }
                            }
                        }
                    }
                }
                if (expectedSha.isNotBlank()) {
                    val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
                    if (!actualSha.equals(expectedSha, ignoreCase = true)) {
                        targetFile.delete()
                        throw SecurityException("Checksum mismatch")
                    }
                }
                activity.runOnUiThread {
                    progressDialog.dismiss()
                    installApk(targetFile)
                }
            } catch (_: Exception) {
                activity.runOnUiThread {
                    progressDialog.dismiss()
                    Toast.makeText(
                        activity,
                        activity.t("Could not download the update right now. Try again later."),
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun installApk(apkFile: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !activity.packageManager.canRequestPackageInstalls()
        ) {
            pendingApkFile = apkFile
            AlertDialog.Builder(activity)
                .setTitle(activity.t("Allow automatic updates"))
                .setMessage(activity.t("Allow this app to install updates once. The update continues when you come back."))
                .setPositiveButton(activity.t("Open settings")) { _, _ ->
                    val intent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}")
                    )
                    requestInstallPermission(intent)
                }
                .setNegativeButton(activity.t("Cancel")) { _, _ ->
                    pendingApkFile = null
                }
                .show()
            return
        }

        commitPackageInstallerSession(apkFile)
    }

    private fun commitPackageInstallerSession(apkFile: File) {
        executor.execute {
            try {
                val packageInstaller = activity.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(activity.packageName)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    }
                }
                val sessionId = packageInstaller.createSession(params)
                packageInstaller.openSession(sessionId).use { session ->
                    session.openWrite("base.apk", 0, apkFile.length()).use { out ->
                        FileInputStream(apkFile).use { input ->
                            input.copyTo(out)
                        }
                        session.fsync(out)
                    }
                    val callbackIntent = Intent(activity, InstallResultReceiver::class.java)
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
                    val pendingIntent = PendingIntent.getBroadcast(
                        activity,
                        sessionId,
                        callbackIntent,
                        flags
                    )
                    session.commit(pendingIntent.intentSender)
                }
            } catch (_: Exception) {
                activity.runOnUiThread {
                    fallbackActionViewInstall(apkFile)
                }
            }
        }
    }

    private fun fallbackActionViewInstall(apkFile: File) {
        val apkUri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
    }

    private fun fetchJson(urlString: String): JSONObject {
        val connection = (URL(urlString).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 10_000
            setRequestProperty("Accept", "application/json")
        }
        if (connection.responseCode !in 200..299) {
            throw IllegalStateException("HTTP ${connection.responseCode}")
        }
        val body = connection.inputStream.bufferedReader().use { it.readText() }
        return JSONObject(body)
    }

    companion object {
        fun compareSemver(left: String, right: String): Int {
            fun parse(v: String) = v.removePrefix("v").removePrefix("V")
                .substringBefore("-")
                .split(".")
                .map { it.toIntOrNull() ?: 0 }
            val leftParts = parse(left)
            val rightParts = parse(right)
            for (i in 0..2) {
                val leftNumber = leftParts.getOrElse(i) { 0 }
                val rightNumber = rightParts.getOrElse(i) { 0 }
                if (leftNumber != rightNumber) return leftNumber.compareTo(rightNumber)
            }
            return 0
        }
    }
}
