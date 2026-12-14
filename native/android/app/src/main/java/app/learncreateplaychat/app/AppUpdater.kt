package app.learncreateplaychat.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

class AppUpdater(private val activity: Activity) {

    private val executor = Executors.newSingleThreadExecutor()

    fun preferredArch(): String {
        val abis = Build.SUPPORTED_ABIS ?: emptyArray()
        if (abis.any { it.equals("x86_64", ignoreCase = true) } &&
            abis.none { it.equals("arm64-v8a", ignoreCase = true) }
        ) {
            return "x64"
        }
        return "arm64"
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
                                "You are up to date (v${BuildConfig.VERSION_NAME}).",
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
                        .setTitle("Update Available (v$latestVersion)")
                        .setMessage("A newer native version of Learn Create Play Chat is ready. Download and install now?")
                        .setPositiveButton("Update Now") { _, _ ->
                            downloadAndInstall(fullUrl, fileName, expectedSha)
                        }
                        .setNegativeButton("Later", null)
                        .show()
                }
            } catch (_: Exception) {
                if (manual) {
                    activity.runOnUiThread {
                        Toast.makeText(
                            activity,
                            "Could not check for updates right now.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        }
    }

    private fun downloadAndInstall(urlString: String, fileName: String, expectedSha: String) {
        Toast.makeText(activity, "Downloading update…", Toast.LENGTH_SHORT).show()
        executor.execute {
            try {
                val updatesDir = File(activity.cacheDir, "updates").apply { mkdirs() }
                val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val targetFile = File(updatesDir, safeName)
                val connection = (URL(urlString).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 15_000
                    readTimeout = 60_000
                    instanceFollowRedirects = true
                }
                if (connection.responseCode !in 200..299) {
                    throw IllegalStateException("Download HTTP ${connection.responseCode}")
                }
                val digest = MessageDigest.getInstance("SHA-256")
                connection.inputStream.use { input ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val count = input.read(buffer)
                            if (count <= 0) break
                            output.write(buffer, 0, count)
                            digest.update(buffer, 0, count)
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
                activity.runOnUiThread { installApk(targetFile) }
            } catch (_: Exception) {
                activity.runOnUiThread {
                    Toast.makeText(
                        activity,
                        "Update download failed. Please try again later.",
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
            AlertDialog.Builder(activity)
                .setTitle("Allow App Installs")
                .setMessage("Enable installing unknown apps for Learn Create Play Chat to apply updates automatically.")
                .setPositiveButton("Open Settings") { _, _ ->
                    val intent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}")
                    )
                    activity.startActivity(intent)
                }
                .setNegativeButton("Cancel", null)
                .show()
            return
        }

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
            val a = parse(left)
            val b = parse(right)
            for (i in 0..2) {
                val av = a.getOrElse(i) { 0 }
                val bv = b.getOrElse(i) { 0 }
                if (av != bv) return av.compareTo(bv)
            }
            return 0
        }
    }
}
