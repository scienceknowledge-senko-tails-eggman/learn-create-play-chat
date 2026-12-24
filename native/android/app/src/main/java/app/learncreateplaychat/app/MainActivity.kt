package app.learncreateplaychat.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Intent
import android.content.res.Configuration
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.content.ContentValues
import org.json.JSONObject
import java.io.File
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var updater: AppUpdater

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermission: PermissionRequest? = null
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var root: FrameLayout

    // Set from page JavaScript on each touch, so drawing or scrolling an inner panel never reloads the page.
    @Volatile private var pullToRefreshAllowed = true

    private var pipRequested = false
    private val siteUri: Uri = Uri.parse(BuildConfig.SITE_URL)
    private val trustedAuthHosts = setOf("github.com", "api.github.com")

    private val installPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        updater.resumePendingInstall()
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val request = pendingWebPermission ?: return@registerForActivityResult
        pendingWebPermission = null
        val allowed = mutableListOf<String>()
        for (resource in request.resources) {
            if (resource == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                grants[Manifest.permission.RECORD_AUDIO] == true
            ) {
                allowed.add(resource)
            } else if (resource == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                grants[Manifest.permission.CAMERA] == true
            ) {
                allowed.add(resource)
            }
        }
        if (allowed.isNotEmpty()) {
            request.grant(allowed.toTypedArray())
        } else {
            request.deny()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pipRequested = intent.action == OPEN_PIP
        updater = AppUpdater(this) { intent ->
            installPermissionLauncher.launch(intent)
        }

        WindowCompat.setDecorFitsSystemWindows(window, false)
        root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#FAF9F6")) }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            if (fullscreenView == null) {
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            } else {
                view.setPadding(0, 0, 0, 0)
            }
            WindowInsetsCompat.CONSUMED
        }
        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(Color.parseColor("#6040AE"))
            setOnRefreshListener {
                if (offlineOverlay.visibility == View.VISIBLE) {
                    offlineOverlay.visibility = View.GONE
                    webView.loadUrl(BuildConfig.SITE_URL)
                } else {
                    webView.reload()
                }
            }
        }

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                useWideViewPort = true
                loadWithOverviewMode = true
                builtInZoomControls = false
                displayZoomControls = false
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = true
                @Suppress("DEPRECATION")
                allowFileAccessFromFileURLs = false
                @Suppress("DEPRECATION")
                allowUniversalAccessFromFileURLs = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    safeBrowsingEnabled = true
                }
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                val television = (resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
                val device = if (television) " LCPC-TV" else ""
                userAgentString = "$userAgentString LearnCreatePlayChatNative/${BuildConfig.VERSION_NAME}$device"
            }
            addJavascriptInterface(NativeBridge(), "lcpcAndroidBridge")
        }
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            !pullToRefreshAllowed || webView.canScrollVertically(-1)
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val target = request?.url ?: return false
                if (isAllowedInApp(target)) return false
                val scheme = target.scheme?.lowercase()
                if (scheme == "https" || scheme == "http" || scheme == "mailto") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, target)) }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                injectNativeBridge(view)
                openPipIfReady()
                CookieManager.getInstance().flush()
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    offlineOverlay.visibility = View.VISIBLE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) return
                if (fullscreenView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                fullscreenView = view
                fullscreenCallback = callback
                root.addView(view, FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                ))
                swipeRefresh.visibility = View.GONE
                WindowInsetsControllerCompat(window, root).apply {
                    hide(WindowInsetsCompat.Type.systemBars())
                    systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                }
                ViewCompat.requestApplyInsets(root)
            }

            override fun onHideCustomView() {
                exitFullscreen()
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val originHost = request.origin?.host
                if (!originHost.equals(siteUri.host, ignoreCase = true)) {
                    request.deny()
                    return
                }
                val needed = mutableListOf<String>()
                if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.RECORD_AUDIO)
                }
                if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.CAMERA)
                }
                if (needed.isEmpty()) {
                    request.grant(request.resources)
                } else {
                    pendingWebPermission = request
                    mediaPermissionLauncher.launch(needed.toTypedArray())
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                saveInPageFile(url, fileName, mimeType)
                return@setDownloadListener
            }
            runCatching {
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimeType)
                    addRequestHeader("User-Agent", userAgent)
                    val cookies = CookieManager.getInstance().getCookie(url)
                    if (!cookies.isNullOrBlank()) addRequestHeader("Cookie", cookies)
                    val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                    setTitle(fileName)
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                }
                val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
                manager.enqueue(request)
            }
        }

        swipeRefresh.addView(webView)
        offlineOverlay = createOfflineOverlay()
        root.addView(swipeRefresh)
        root.addView(offlineOverlay)
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (fullscreenView != null) {
                    fullscreenCallback?.onCustomViewHidden()
                    exitFullscreen()
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.loadUrl(BuildConfig.SITE_URL)
        updater.checkForUpdates(manual = false)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == OPEN_PIP) {
            pipRequested = true
            openPipIfReady()
        }
    }

    private fun openPipIfReady() {
        if (!pipRequested || webView.progress < 100) return
        val page = webView.url ?: return
        if (Uri.parse(page).host != siteUri.host) return
        pipRequested = false
        webView.evaluateJavascript("document.getElementById('pip-helper')?.click()", null)
    }

    private fun isAllowedInApp(target: Uri): Boolean {
        val host = target.host?.lowercase() ?: return false
        if (host == siteUri.host?.lowercase()) return true
        if (target.scheme == "https" && trustedAuthHosts.contains(host)) {
            val path = target.path ?: ""
            return path.startsWith("/login") || path.startsWith("/sessions") || path.startsWith("/session")
        }
        return false
    }

    private fun injectNativeBridge(view: WebView?) {
        val arch = updater.preferredArch()
        val version = BuildConfig.VERSION_NAME
        val rawManufacturer = (Build.MANUFACTURER ?: "").trim()
        val manufacturer = rawManufacturer.replaceFirstChar { it.uppercase() }.take(24)
        val rawModel = (Build.MODEL ?: "").trim()
        val cleanModel = if (manufacturer.isNotEmpty() && rawModel.startsWith(manufacturer, ignoreCase = true)) {
            rawModel.drop(manufacturer.length).trim()
        } else {
            rawModel
        }.take(32)
        val deviceJson = JSONObject().apply {
            put("os", "android")
            put("arch", arch)
            put("manufacturer", manufacturer)
            put("model", cleanModel)
        }.toString()
        val script = """
            window.lcpcNative = {
              platform: 'android',
              arch: '$arch',
              version: '$version',
              deviceInfo: $deviceJson,
              checkForUpdates: function() {
                if (window.lcpcAndroidBridge) window.lcpcAndroidBridge.checkForUpdates();
                return Promise.resolve({ ok: true });
              }
            };
            if (!window.lcpcPullGuard) {
              window.lcpcPullGuard = true;
              var blocksPull = function(target) {
                for (var node = target; node && node !== document.body; node = node.parentElement) {
                  if (node.matches && node.matches('canvas, iframe, video, textarea, select, input[type=range], [contenteditable=""], [contenteditable=true], [data-no-pull-refresh]')) return true;
                  if (node.scrollTop > 0) return true;
                }
                return false;
              };
              document.addEventListener('touchstart', function(event) {
                window.lcpcAndroidBridge.setPullToRefreshAllowed(!blocksPull(event.target));
              }, { capture: true, passive: true });
            }
        """.trimIndent()
        view?.evaluateJavascript(script, null)
    }

    private fun createOfflineOverlay(): LinearLayout {
        val density = resources.displayMetrics.density
        val pad = (28 * density).toInt()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.parseColor("#FAF9F6"))
            visibility = View.GONE

            addView(TextView(context).apply {
                text = "Unable to reach the playground"
                textSize = 22f
                setTextColor(Color.parseColor("#251749"))
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = "Check your internet connection. Learn Create Play Chat syncs live with the main site."
                textSize = 15f
                setTextColor(Color.parseColor("#5B5170"))
                gravity = Gravity.CENTER
                setPadding(0, (12 * density).toInt(), 0, (24 * density).toInt())
            })
            addView(Button(context).apply {
                text = "Try again"
                setBackgroundColor(Color.parseColor("#6040AE"))
                setTextColor(Color.WHITE)
                setOnClickListener {
                    offlineOverlay.visibility = View.GONE
                    webView.loadUrl(BuildConfig.SITE_URL)
                }
            })
        }
    }

    private fun exitFullscreen() {
        val view = fullscreenView ?: return
        root.removeView(view)
        fullscreenView = null
        fullscreenCallback = null
        swipeRefresh.visibility = View.VISIBLE
        WindowInsetsControllerCompat(window, root).show(WindowInsetsCompat.Type.systemBars())
        ViewCompat.requestApplyInsets(root)
    }

    private fun saveInPageFile(url: String, fileName: String, mimeType: String?) {
        val safeName = JSONObject.quote(fileName)
        val safeType = JSONObject.quote(mimeType ?: "application/octet-stream")
        val safeUrl = JSONObject.quote(url)
        val script = """
            (function() {
              fetch($safeUrl).then(function(response) { return response.blob(); }).then(function(blob) {
                var reader = new FileReader();
                reader.onloadend = function() {
                  var data = String(reader.result || '');
                  window.lcpcAndroidBridge.saveFile($safeName, blob.type || $safeType, data.slice(data.indexOf(',') + 1));
                };
                reader.readAsDataURL(blob);
              }).catch(function() { window.lcpcAndroidBridge.saveFailed(); });
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun writeToDownloads(fileName: String, mimeType: String, bytes: ByteArray): Boolean {
        val cleanName = fileName.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "download" }
        return runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return@runCatching false
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return@runCatching false
            } else {
                @Suppress("DEPRECATION")
                val folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                folder.mkdirs()
                File(folder, cleanName).writeBytes(bytes)
            }
            true
        }.getOrDefault(false)
    }

    private fun showToast(message: String) {
        runOnUiThread {
            android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show()
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun checkForUpdates() {
            updater.checkForUpdates(manual = true)
        }

        @JavascriptInterface
        fun setPullToRefreshAllowed(allowed: Boolean) {
            pullToRefreshAllowed = allowed
        }

        @JavascriptInterface
        fun saveFile(fileName: String, mimeType: String, base64Data: String) {
            val bytes = runCatching { Base64.decode(base64Data, Base64.DEFAULT) }.getOrNull()
            val saved = bytes != null && writeToDownloads(fileName, mimeType, bytes)
            showToast(if (saved) "Saved to Downloads: $fileName" else "Could not save $fileName")
        }

        @JavascriptInterface
        fun saveFailed() {
            showToast("Could not save this file")
        }
    }
}
