package com.music7k.app

import android.Manifest
import android.animation.ObjectAnimator
import android.annotation.SuppressLint
import android.app.Dialog
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlin.math.abs

class AndroidAudioBridge(
    private val activity: MainActivity
) {
    @JavascriptInterface
    fun syncNowPlaying(
        title: String,
        artist: String,
        artworkUrl: String,
        videoId: String,
        isPlaying: Boolean,
        durationSec: Double,
        positionSec: Double
    ) {
        activity.updateNativeMediaState(
            videoId = videoId,
            title = title,
            artist = artist,
            artworkUrl = artworkUrl,
            isPlaying = isPlaying,
            durationMs = (durationSec * 1000.0).toLong().coerceAtLeast(0L),
            positionMs = (positionSec * 1000.0).toLong().coerceAtLeast(0L)
        )
    }

    @JavascriptInterface
    fun stopService() {
        activity.stopNativeMediaService()
    }

    @JavascriptInterface
    fun openLocalPlayer() {
        activity.runOnUiThread {
            activity.openLocalPlayerActivity()
        }
    }

    @JavascriptInterface
    fun isLocalPlayerAvailable(): Boolean = true
}

class MainActivity : AppCompatActivity() {

    companion object {
        const val ACTION_OPEN_LOCAL_PLAYER = "com.music7k.app.ACTION_OPEN_LOCAL_PLAYER"
        private const val PREFS_LOCAL_FAB = "7k_local_fab"
        private const val KEY_FAB_Y_FRACTION = "y_fraction"
        private const val DEFAULT_FAB_Y_FRACTION = 0.42f
    }

    private lateinit var webView: BackgroundAwareWebView
    private lateinit var splashOverlay: FrameLayout
    private lateinit var errorOverlay: FrameLayout
    private lateinit var errorTextView: TextView
    private var logoSpinAnimator: ObjectAnimator? = null
    private var authDialog: Dialog? = null

    @Volatile
    private var keepBackgroundAudio = false

    @Volatile
    private var hasLoadedTrack = false

    private val commandReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val cmd = intent?.getStringExtra(MediaPlaybackService.EXTRA_COMMAND) ?: return
            val value = intent.getDoubleExtra(MediaPlaybackService.EXTRA_VALUE, 0.0)
            webView.post {
                val safeCmd = cmd.replace("'", "")
                webView.evaluateJavascript(
                    "window.__7kNativeMediaAction && window.__7kNativeMediaAction('$safeCmd', $value);",
                    null
                )
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        configureDarkSystemBars()
        requestNotificationPermissionIfNeeded()

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#050915"))
        }

        webView = BackgroundAwareWebView(this).apply {
            setBackgroundColor(Color.parseColor("#050915"))
            overScrollMode = View.OVER_SCROLL_NEVER
            isFocusable = true
            isFocusableInTouchMode = true

            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.allowFileAccess = false
            settings.setSupportMultipleWindows(true)
            settings.javaScriptCanOpenWindowsAutomatically = true
            settings.userAgentString = settings.userAgentString.replace("; wv)", ")")

            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

            webChromeClient = object : WebChromeClient() {
                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean {
                    val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                    val popupWebView = WebView(this@MainActivity).apply {
                        setBackgroundColor(Color.parseColor("#050915"))
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.setSupportMultipleWindows(true)
                        settings.javaScriptCanOpenWindowsAutomatically = true
                        settings.userAgentString = settings.userAgentString.replace("; wv)", ")")
                        CookieManager.getInstance().setAcceptCookie(true)
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

                        webChromeClient = object : WebChromeClient() {
                            override fun onCloseWindow(window: WebView?) {
                                authDialog?.dismiss()
                                authDialog = null
                                destroy()
                            }
                        }

                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(
                                v: WebView?,
                                req: WebResourceRequest?
                            ): Boolean = false
                        }
                    }

                    authDialog?.dismiss()
                    val dialog = Dialog(this@MainActivity, android.R.style.Theme_DeviceDefault_NoActionBar).apply {
                        setContentView(
                            popupWebView,
                            ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        )
                        setOnDismissListener {
                            popupWebView.destroy()
                            if (authDialog === this) {
                                authDialog = null
                            }
                        }
                    }
                    authDialog = dialog
                    dialog.show()
                    transport.webView = popupWebView
                    resultMsg.sendToTarget()
                    return true
                }

                override fun onCloseWindow(window: WebView?) {
                    authDialog?.dismiss()
                    authDialog = null
                }
            }
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    dismissSplashOverlay()
                }

                override fun onReceivedHttpError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    errorResponse: WebResourceResponse?
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    val status = errorResponse?.statusCode ?: 0
                    if (request?.isForMainFrame == true && status >= 400) {
                        showErrorOverlay("Server returned HTTP $status for ${request.url}")
                    }
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        val desc = error?.description?.toString() ?: "Unable to connect"
                        showErrorOverlay("Connection error: $desc")
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val host = uri.host ?: return false
                    val appHost = Uri.parse(BuildConfig.APP_URL).host ?: ""
                    val isInternalOrMedia =
                        host == appHost ||
                            host.endsWith(".vercel.app") ||
                            host.endsWith("youtube.com") ||
                            host.endsWith("youtu.be") ||
                            host.endsWith("ytimg.com") ||
                            host.endsWith("google.com") ||
                            host.endsWith("googleusercontent.com") ||
                            host.endsWith("gstatic.com") ||
                            host.endsWith("googleapis.com") ||
                            host.endsWith("firebaseapp.com")

                    if (isInternalOrMedia) {
                        return false
                    }

                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }
            }

            addJavascriptInterface(AndroidAudioBridge(this@MainActivity), "AndroidAudioBridge")
        }

        splashOverlay = createSplashOverlay()
        errorOverlay = createErrorOverlay()
        val localPill = createLocalPlayerPill(rootContainer)

        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        rootContainer.addView(
            localPill,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.END
            )
        )
        rootContainer.addView(
            errorOverlay,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        rootContainer.addView(
            splashOverlay,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(rootContainer)
        webView.loadUrl(BuildConfig.APP_URL)

        splashOverlay.postDelayed({ dismissSplashOverlay() }, 4500L)
        handleShortcutIntent(intent)

        ContextCompat.registerReceiver(
            this,
            commandReceiver,
            IntentFilter(MediaPlaybackService.BROADCAST_WEB_COMMAND),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else if (keepBackgroundAudio || hasLoadedTrack) {
                        moveTaskToBack(true)
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )
    }

    private fun configureDarkSystemBars() {
        val bg = Color.parseColor("#050915")
        window.statusBarColor = bg
        window.navigationBarColor = bg
        WindowCompat.getInsetsController(window, window.decorView)?.apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
        }
    }

    private fun createSplashOverlay(): FrameLayout {
        val density = resources.displayMetrics.density
        val overlay = FrameLayout(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(
                    Color.parseColor("#0A1638"),
                    Color.parseColor("#050915"),
                    Color.parseColor("#03060E")
                )
            )
            isClickable = true
            isFocusable = false
            isFocusableInTouchMode = false
        }

        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }

        val discSize = (108 * density).toInt()
        val ringDrawable = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#0B132B"))
            setStroke((2 * density).toInt(), Color.parseColor("#60A5FA"))
        }

        val discFrame = FrameLayout(this).apply {
            background = ringDrawable
            val pad = (10 * density).toInt()
            setPadding(pad, pad, pad, pad)
        }

        val logoImage = ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher_round)
            scaleType = ImageView.ScaleType.CENTER_CROP
            clipToOutline = true
            outlineProvider = object : android.view.ViewOutlineProvider() {
                override fun getOutline(view: View, outline: android.graphics.Outline) {
                    outline.setOval(0, 0, view.width, view.height)
                }
            }
        }
        discFrame.addView(
            logoImage,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        logoSpinAnimator = ObjectAnimator.ofFloat(discFrame, View.ROTATION, 0f, 360f).apply {
            duration = 6000L
            repeatCount = ObjectAnimator.INFINITE
            interpolator = LinearInterpolator()
            start()
        }

        val titleView = TextView(this).apply {
            text = "7K Music"
            setTextColor(Color.WHITE)
            textSize = 20f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(0, (18 * density).toInt(), 0, (4 * density).toInt())
        }

        val subtitleView = TextView(this).apply {
            text = "Background Audio Focus Ready"
            setTextColor(Color.parseColor("#93C5FD"))
            textSize = 12f
            gravity = Gravity.CENTER
            alpha = 0.85f
        }

        column.addView(discFrame, LinearLayout.LayoutParams(discSize, discSize))
        column.addView(titleView)
        column.addView(subtitleView)

        val centerParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        )
        overlay.addView(column, centerParams)
        return overlay
    }

    private fun createErrorOverlay(): FrameLayout {
        val density = resources.displayMetrics.density
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#050915"))
            visibility = View.GONE
            isClickable = true
            isFocusable = false
            isFocusableInTouchMode = false
        }

        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            val pad = (28 * density).toInt()
            setPadding(pad, pad, pad, pad)
        }

        val heading = TextView(this).apply {
            text = "Could Not Reach 7K Music"
            setTextColor(Color.WHITE)
            textSize = 18f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
        }

        errorTextView = TextView(this).apply {
            text = "Check your internet connection and tap retry."
            setTextColor(Color.parseColor("#BFDBFE"))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, (10 * density).toInt(), 0, (20 * density).toInt())
        }

        val retryBtn = Button(this).apply {
            text = "Reload 7K Music"
            setTextColor(Color.parseColor("#050915"))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 14 * density
                setColor(Color.parseColor("#DBEAFE"))
            }
            val hPad = (22 * density).toInt()
            val vPad = (10 * density).toInt()
            setPadding(hPad, vPad, hPad, vPad)
            setOnClickListener {
                errorOverlay.visibility = View.GONE
                webView.loadUrl(BuildConfig.APP_URL)
            }
        }

        val localBtn = Button(this).apply {
            text = "Open Local Player (Offline)"
            setTextColor(Color.parseColor("#DBEAFE"))
            isAllCaps = false
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 14 * density
                setColor(Color.parseColor("#182442"))
                setStroke((1 * density).toInt().coerceAtLeast(1), Color.parseColor("#5560A5FA"))
            }
            val hPad = (22 * density).toInt()
            val vPad = (10 * density).toInt()
            setPadding(hPad, vPad, hPad, vPad)
            setOnClickListener {
                openLocalPlayerActivity()
            }
        }

        val localBtnParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            topMargin = (12 * density).toInt()
        }

        column.addView(heading)
        column.addView(errorTextView)
        column.addView(retryBtn)
        column.addView(localBtn, localBtnParams)

        overlay.addView(
            column,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        )
        return overlay
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun createLocalPlayerPill(container: FrameLayout): View {
        val density = resources.displayMetrics.density
        val prefs = getSharedPreferences(PREFS_LOCAL_FAB, Context.MODE_PRIVATE)
        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        val topMarginPx = (64 * density).toInt()
        val bottomMarginPx = (120 * density).toInt()

        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            isClickable = true
            isFocusable = true
            elevation = 8 * density
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadii = floatArrayOf(
                    18 * density, 18 * density,
                    0f, 0f,
                    0f, 0f,
                    18 * density, 18 * density
                )
                setColor(Color.parseColor("#B80B132B"))
                setStroke((1 * density).toInt().coerceAtLeast(1), Color.parseColor("#6660A5FA"))
            }
            setPadding(
                (11 * density).toInt(),
                (8 * density).toInt(),
                (10 * density).toInt(),
                (8 * density).toInt()
            )
            contentDescription = "Open Local Player"
        }

        val dot = View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#60A5FA"))
            }
        }
        val dotSize = (6 * density).toInt()
        pill.addView(
            dot,
            LinearLayout.LayoutParams(dotSize, dotSize).apply {
                marginEnd = (6 * density).toInt()
            }
        )

        val label = TextView(this).apply {
            text = "Local"
            setTextColor(Color.parseColor("#F1F5F9"))
            textSize = 11.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            letterSpacing = 0.02f
        }
        pill.addView(label)

        fun applySavedY() {
            val h = container.height
            val ph = pill.height
            if (h <= 0 || ph <= 0) return
            val minY = topMarginPx.toFloat()
            val maxY = (h - ph - bottomMarginPx).toFloat().coerceAtLeast(minY)
            val savedFraction = prefs.getFloat(KEY_FAB_Y_FRACTION, DEFAULT_FAB_Y_FRACTION)
                .coerceIn(0f, 1f)
            pill.translationY = minY + (maxY - minY) * savedFraction
        }

        container.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            applySavedY()
        }
        pill.post { applySavedY() }

        var downRawY = 0f
        var startTransY = 0f
        var isDragging = false

        pill.setOnTouchListener { v, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawY = event.rawY
                    startTransY = v.translationY
                    isDragging = false
                    v.animate().alpha(1f).setDuration(90L).start()
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dy = event.rawY - downRawY
                    if (!isDragging && abs(dy) > touchSlop) {
                        isDragging = true
                    }
                    if (isDragging) {
                        val minY = topMarginPx.toFloat()
                        val maxY = (container.height - v.height - bottomMarginPx)
                            .toFloat()
                            .coerceAtLeast(minY)
                        v.translationY = (startTransY + dy).coerceIn(minY, maxY)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    v.animate().alpha(0.88f).setDuration(140L).start()
                    if (isDragging) {
                        val minY = topMarginPx.toFloat()
                        val maxY = (container.height - v.height - bottomMarginPx)
                            .toFloat()
                            .coerceAtLeast(minY)
                        val span = (maxY - minY).coerceAtLeast(1f)
                        val fraction = ((v.translationY - minY) / span).coerceIn(0f, 1f)
                        prefs.edit().putFloat(KEY_FAB_Y_FRACTION, fraction).apply()
                    } else {
                        v.performClick()
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    v.animate().alpha(0.88f).setDuration(140L).start()
                    true
                }
                else -> false
            }
        }

        pill.alpha = 0.88f
        pill.setOnClickListener {
            openLocalPlayerActivity()
        }
        return pill
    }

    fun openLocalPlayerActivity() {
        startActivity(Intent(this, LocalPlayerActivity::class.java))
    }

    private fun handleShortcutIntent(intent: Intent?) {
        if (intent?.action == ACTION_OPEN_LOCAL_PLAYER) {
            intent.action = null
            openLocalPlayerActivity()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShortcutIntent(intent)
    }

    private fun showErrorOverlay(message: String) {
        dismissSplashOverlay()
        errorTextView.text = message
        errorOverlay.visibility = View.VISIBLE
    }

    private fun dismissSplashOverlay() {
        if (splashOverlay.visibility != View.VISIBLE) return
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(280L)
            .withEndAction {
                logoSpinAnimator?.cancel()
                splashOverlay.isClickable = false
                splashOverlay.visibility = View.GONE
                webView.requestFocus()
            }
            .start()
    }

    fun updateNativeMediaState(
        videoId: String,
        title: String,
        artist: String,
        artworkUrl: String,
        isPlaying: Boolean,
        durationMs: Long,
        positionMs: Long
    ) {
        keepBackgroundAudio = isPlaying
        hasLoadedTrack = videoId.isNotBlank() || title.isNotBlank()

        runOnUiThread {
            webView.keepActiveInBackground = keepBackgroundAudio || hasLoadedTrack
            if (keepBackgroundAudio) {
                webView.onResume()
                webView.resumeTimers()
            }
        }

        val intent = Intent(this, MediaPlaybackService::class.java).apply {
            action = MediaPlaybackService.ACTION_SYNC_STATE
            putExtra(MediaPlaybackService.EXTRA_VIDEO_ID, videoId)
            putExtra(MediaPlaybackService.EXTRA_TITLE, title)
            putExtra(MediaPlaybackService.EXTRA_ARTIST, artist)
            putExtra(MediaPlaybackService.EXTRA_ARTWORK_URL, artworkUrl)
            putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying)
            putExtra(MediaPlaybackService.EXTRA_DURATION_MS, durationMs)
            putExtra(MediaPlaybackService.EXTRA_POSITION_MS, positionMs)
        }
        try {
            ContextCompat.startForegroundService(this, intent)
        } catch (_: Exception) {
            try {
                startService(intent)
            } catch (_: Exception) {
            }
        }
    }

    fun stopNativeMediaService() {
        keepBackgroundAudio = false
        hasLoadedTrack = false
        runOnUiThread {
            webView.keepActiveInBackground = false
        }
        try {
            startService(Intent(this, MediaPlaybackService::class.java).setAction(MediaPlaybackService.ACTION_STOP))
        } catch (_: Exception) {
        }
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        webView.resumeTimers()
        webView.evaluateJavascript(
            "window.__7kNativeInBackground = false;",
            null
        )
    }

    override fun onPause() {
        webView.evaluateJavascript(
            "window.__7kNativeInBackground = true; window.__7kAppBackgroundedAt = Date.now();",
            null
        )
        if (keepBackgroundAudio || hasLoadedTrack) {
            webView.keepActiveInBackground = true
            webView.onResume()
            webView.resumeTimers()
        } else {
            webView.onPause()
        }
        super.onPause()
    }

    override fun onStop() {
        if (keepBackgroundAudio || hasLoadedTrack) {
            webView.keepActiveInBackground = true
            webView.onResume()
            webView.resumeTimers()
        }
        super.onStop()
    }

    override fun onDestroy() {
        authDialog?.dismiss()
        authDialog = null
        logoSpinAnimator?.cancel()
        try {
            unregisterReceiver(commandReceiver)
        } catch (_: Exception) {
        }
        if (!keepBackgroundAudio && !LocalPlaybackStateHolder.isPlaying) {
            stopService(Intent(this, MediaPlaybackService::class.java))
        }
        webView.destroy()
        super.onDestroy()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    1001
                )
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 1001 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            if (hasLoadedTrack) {
                try {
                    startService(
                        Intent(this, MediaPlaybackService::class.java)
                            .setAction(MediaPlaybackService.ACTION_REFRESH_NOTIFICATION)
                    )
                } catch (_: Exception) {
                }
            }
        }
    }
}
