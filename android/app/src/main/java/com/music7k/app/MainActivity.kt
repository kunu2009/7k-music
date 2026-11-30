package com.music7k.app

import android.Manifest
import android.animation.ObjectAnimator
import android.annotation.SuppressLint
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
import android.view.Gravity
import android.view.View
import android.view.animation.LinearInterpolator
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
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
}

class MainActivity : AppCompatActivity() {

    private lateinit var webView: BackgroundAwareWebView
    private lateinit var splashOverlay: FrameLayout
    private var logoSpinAnimator: ObjectAnimator? = null

    @Volatile
    private var keepBackgroundAudio = false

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

            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.allowFileAccess = false

            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    dismissSplashOverlay()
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
                            host.endsWith("youtube.com") ||
                            host.endsWith("youtu.be") ||
                            host.endsWith("google.com") ||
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

        rootContainer.addView(
            webView,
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

        // Failsafe dismissal if remote assets load slowly
        splashOverlay.postDelayed({ dismissSplashOverlay() }, 4500L)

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
                    } else if (keepBackgroundAudio) {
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

    private fun dismissSplashOverlay() {
        if (splashOverlay.visibility != View.VISIBLE) return
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(280L)
            .withEndAction {
                logoSpinAnimator?.cancel()
                splashOverlay.visibility = View.GONE
            }
            .start()
    }

    fun updateNativeMediaState(
        title: String,
        artist: String,
        artworkUrl: String,
        isPlaying: Boolean,
        durationMs: Long,
        positionMs: Long
    ) {
        keepBackgroundAudio = isPlaying
        runOnUiThread {
            webView.keepActiveInBackground = isPlaying
        }

        val intent = Intent(this, MediaPlaybackService::class.java).apply {
            action = MediaPlaybackService.ACTION_SYNC_STATE
            putExtra(MediaPlaybackService.EXTRA_TITLE, title)
            putExtra(MediaPlaybackService.EXTRA_ARTIST, artist)
            putExtra(MediaPlaybackService.EXTRA_ARTWORK_URL, artworkUrl)
            putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying)
            putExtra(MediaPlaybackService.EXTRA_DURATION_MS, durationMs)
            putExtra(MediaPlaybackService.EXTRA_POSITION_MS, positionMs)
        }
        ContextCompat.startForegroundService(this, intent)
    }

    fun stopNativeMediaService() {
        keepBackgroundAudio = false
        runOnUiThread {
            webView.keepActiveInBackground = false
        }
        startService(Intent(this, MediaPlaybackService::class.java).setAction(MediaPlaybackService.ACTION_STOP))
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        webView.resumeTimers()
    }

    override fun onPause() {
        if (keepBackgroundAudio) {
            webView.onResume()
            webView.resumeTimers()
        } else {
            webView.onPause()
        }
        super.onPause()
    }

    override fun onDestroy() {
        logoSpinAnimator?.cancel()
        try {
            unregisterReceiver(commandReceiver)
        } catch (_: Exception) {
        }
        if (!keepBackgroundAudio) {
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
}
