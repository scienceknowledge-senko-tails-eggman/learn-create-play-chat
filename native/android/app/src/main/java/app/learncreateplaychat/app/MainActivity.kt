package app.learncreateplaychat.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import org.json.JSONObject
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
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var updater: AppUpdater

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermission: PermissionRequest? = null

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
        updater = AppUpdater(this) { intent ->
            installPermissionLauncher.launch(intent)
        }

        val root = FrameLayout(this)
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
                userAgentString = "$userAgentString LearnCreatePlayChatNative/${BuildConfig.VERSION_NAME}"
            }
            addJavascriptInterface(NativeBridge(), "lcpcAndroidBridge")
            setOnScrollChangeListener { _, _, scrollY, _, _ ->
                swipeRefresh.isEnabled = scrollY == 0
            }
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
                if (webView.canGoBack()) {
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
                    visibility = View.GONE
                    webView.loadUrl(BuildConfig.SITE_URL)
                }
            })
        }
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun checkForUpdates() {
            updater.checkForUpdates(manual = true)
        }
    }
}
