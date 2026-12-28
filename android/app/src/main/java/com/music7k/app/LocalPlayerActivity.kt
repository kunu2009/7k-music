package com.music7k.app

import android.Manifest
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.animation.LinearInterpolator
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.File
import java.util.concurrent.Executors

class LocalPlayerActivity : AppCompatActivity() {

    private enum class Tab { LIBRARY, DOWNLOADS, GET_AUDIO }

    private var activeTab = Tab.LIBRARY
    private var sortMode = LocalSortMode.RECENT
    private var searchQuery = ""

    private var allTracks: List<LocalTrack> = emptyList()
    private var displayedTracks: List<LocalTrack> = emptyList()
    private var downloadEntries: List<DownloadEntry> = emptyList()

    private var currentTrackId = ""
    private var currentAccentColor = Color.parseColor("#60A5FA")
    private var isPlaying = false
    private var isSeekingUser = false
    private var currentDurationMs = 0L
    private var currentPositionMs = 0L
    private var shuffleEnabled = false
    private var repeatMode = LocalPlaybackStateHolder.REPEAT_OFF

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newFixedThreadPool(2)

    // UI References
    private lateinit var rootContainer: FrameLayout
    private lateinit var headerBgView: View
    private lateinit var tabLibraryBtn: TextView
    private lateinit var tabDownloadsBtn: TextView
    private lateinit var tabGetAudioBtn: TextView
    private lateinit var listSection: LinearLayout
    private lateinit var downloaderSection: ScrollView
    private lateinit var searchInput: EditText
    private lateinit var sortChipBtn: TextView
    private lateinit var trackCountText: TextView
    private lateinit var trackListView: ListView
    private lateinit var emptyStateLayout: LinearLayout
    private lateinit var emptyTitleText: TextView
    private lateinit var emptyDescText: TextView
    private lateinit var grantPermBtn: Button
    private lateinit var pickFilesEmptyBtn: Button

    // Downloader UI
    private lateinit var urlInput: EditText
    private lateinit var titleInput: EditText
    private lateinit var downloadBtn: Button
    private lateinit var downloadStatusText: TextView
    private lateinit var downloadsQueueContainer: LinearLayout

    // Mini player UI
    private lateinit var miniPlayerBar: LinearLayout
    private lateinit var miniProgressBar: ProgressBar
    private lateinit var miniArtView: ImageView
    private lateinit var miniTitleView: TextView
    private lateinit var miniArtistView: TextView
    private lateinit var miniPlayPauseBtn: ImageButton
    private lateinit var miniNextBtn: ImageButton

    // Full Now Playing overlay UI
    private lateinit var fullPlayerOverlay: LinearLayout
    private lateinit var fullVinylView: ImageView
    private lateinit var fullTitleView: TextView
    private lateinit var fullArtistView: TextView
    private lateinit var fullAlbumView: TextView
    private lateinit var fullSeekBar: SeekBar
    private lateinit var fullElapsedText: TextView
    private lateinit var fullDurationText: TextView
    private lateinit var fullShuffleBtn: TextView
    private lateinit var fullRepeatBtn: TextView
    private lateinit var fullPlayPauseBtn: ImageButton
    private var vinylSpinAnimator: ObjectAnimator? = null
    private var lastFullArtTrackId = ""

    private lateinit var trackAdapter: LocalTrackAdapter

    private val downloadPollRunnable = object : Runnable {
        override fun run() {
            if (activeTab == Tab.GET_AUDIO) {
                refreshDownloadQueueUi()
                val hasActive = downloadEntries.any {
                    it.status == DownloadManager.STATUS_RUNNING ||
                        it.status == DownloadManager.STATUS_PENDING ||
                        it.status == DownloadManager.STATUS_PAUSED
                }
                if (hasActive) {
                    mainHandler.postDelayed(this, 1200L)
                }
            }
        }
    }

    private val audioPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        loadTracksAsync()
    }

    private val pickAudioLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris: List<Uri> ->
        if (uris.isEmpty()) return@registerForActivityResult
        ioExecutor.execute {
            var added = 0
            for (uri in uris) {
                try {
                    contentResolver.takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                } catch (_: Exception) {
                }
                if (LocalAudioRepository.addSafImport(this, uri) != null) {
                    added += 1
                }
            }
            mainHandler.post {
                if (added > 0) {
                    Toast.makeText(
                        this,
                        "Added $added audio ${if (added == 1) "file" else "files"}",
                        Toast.LENGTH_SHORT
                    ).show()
                    activeTab = Tab.LIBRARY
                    updateTabStyles()
                    loadTracksAsync()
                }
            }
        }
    }

    private val localStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent == null) return
            val nextTrackId = intent.getStringExtra(MediaPlaybackService.EXTRA_LOCAL_TRACK_ID) ?: ""
            val title = intent.getStringExtra(MediaPlaybackService.EXTRA_TITLE) ?: ""
            val artist = intent.getStringExtra(MediaPlaybackService.EXTRA_ARTIST) ?: ""
            val album = intent.getStringExtra(MediaPlaybackService.EXTRA_LOCAL_ALBUM) ?: ""
            val nextPlaying = intent.getBooleanExtra(MediaPlaybackService.EXTRA_IS_PLAYING, false)
            val durMs = intent.getLongExtra(MediaPlaybackService.EXTRA_DURATION_MS, 0L)
            val posMs = intent.getLongExtra(MediaPlaybackService.EXTRA_POSITION_MS, 0L)
            val shuf = intent.getBooleanExtra(MediaPlaybackService.EXTRA_LOCAL_SHUFFLE, false)
            val rep = intent.getIntExtra(
                MediaPlaybackService.EXTRA_LOCAL_REPEAT,
                LocalPlaybackStateHolder.REPEAT_OFF
            )
            val accent = intent.getIntExtra(
                MediaPlaybackService.EXTRA_LOCAL_ACCENT,
                Color.parseColor("#60A5FA")
            )

            val trackChanged = nextTrackId != currentTrackId
            val accentChanged = accent != currentAccentColor
            currentTrackId = nextTrackId
            isPlaying = nextPlaying
            currentDurationMs = durMs
            if (!isSeekingUser) {
                currentPositionMs = posMs
            }
            shuffleEnabled = shuf
            repeatMode = rep
            currentAccentColor = accent

            if (accentChanged) {
                applyDynamicTheme()
            }
            updatePlaybackUi(title, artist, album, trackChanged)
        }
    }

    private val downloadCompleteReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
            scanDownloadsFolder()
            refreshDownloadQueueUi()
            mainHandler.postDelayed({ loadTracksAsync() }, 650L)
            Toast.makeText(this@LocalPlayerActivity, "Audio download finished", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        configureDarkSystemBars()
        buildUi()
        applyDynamicTheme()

        ContextCompat.registerReceiver(
            this,
            localStateReceiver,
            IntentFilter(MediaPlaybackService.BROADCAST_LOCAL_STATE),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )

        val dlFilter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.registerReceiver(
                this,
                downloadCompleteReceiver,
                dlFilter,
                ContextCompat.RECEIVER_EXPORTED
            )
        } else {
            registerReceiver(downloadCompleteReceiver, dlFilter)
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (fullPlayerOverlay.visibility == View.VISIBLE) {
                        hideFullPlayer()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        if (!hasAudioReadPermission()) {
            requestAudioPermission()
        }
        loadTracksAsync()
        refreshDownloadQueueUi()
        syncFromHolderIfActive()
        sendServiceAction(MediaPlaybackService.ACTION_LOCAL_QUERY_STATE)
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

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun buildUi() {
        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#050915"))
        }

        // Dynamic ambient cover glow backdrop
        headerBgView = View(this)
        rootContainer.addView(
            headerBgView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        val mainColumn = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        // Top Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(14), dp(14), dp(8))
        }

        val backBtn = TextView(this).apply {
            text = "‹"
            setTextColor(Color.WHITE)
            textSize = 24f
            gravity = Gravity.CENTER
            includeFontPadding = false
            background = roundBg(Color.argb(26, 255, 255, 255), 999)
            contentDescription = "Back to Streaming"
            setPadding(0, 0, dp(2), dp(2))
            setOnClickListener { finish() }
        }
        topBar.addView(backBtn, LinearLayout.LayoutParams(dp(42), dp(42)))

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), 0, dp(8), 0)
        }
        val titleText = TextView(this).apply {
            text = "Local Player"
            setTextColor(Color.WHITE)
            textSize = 20f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        trackCountText = TextView(this).apply {
            text = "Offline audio on device"
            setTextColor(Color.argb(155, 255, 255, 255))
            textSize = 11.5f
        }
        titleCol.addView(titleText)
        titleCol.addView(trackCountText)
        topBar.addView(
            titleCol,
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        )

        val addFilesBtn = TextView(this).apply {
            text = "+ Files"
            setTextColor(Color.WHITE)
            textSize = 12f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundBg(Color.argb(30, 255, 255, 255), 999)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            setOnClickListener {
                pickAudioLauncher.launch(arrayOf("audio/*"))
            }
        }
        topBar.addView(addFilesBtn)

        val refreshBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_popup_sync)
            background = roundBg(Color.argb(26, 255, 255, 255), 999)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            contentDescription = "Refresh local songs"
            setPadding(dp(9), dp(9), dp(9), dp(9))
            setOnClickListener {
                scanDownloadsFolder()
                loadTracksAsync()
                refreshDownloadQueueUi()
                Toast.makeText(this@LocalPlayerActivity, "Rescanning device audio…", Toast.LENGTH_SHORT).show()
            }
        }
        val refreshParams = LinearLayout.LayoutParams(dp(40), dp(40)).apply {
            marginStart = dp(8)
        }
        topBar.addView(refreshBtn, refreshParams)

        mainColumn.addView(topBar)

        // Segmented Tab Row
        val tabRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            background = roundBg(Color.argb(20, 255, 255, 255), 999)
            setPadding(dp(4), dp(4), dp(4), dp(4))
        }
        val tabRowParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            setMargins(dp(14), dp(4), dp(14), dp(10))
        }

        tabLibraryBtn = makeTabChip("Library") {
            activeTab = Tab.LIBRARY
            updateTabStyles()
            applyFilterAndSort()
        }
        tabDownloadsBtn = makeTabChip("7K Downloads") {
            activeTab = Tab.DOWNLOADS
            updateTabStyles()
            applyFilterAndSort()
        }
        tabGetAudioBtn = makeTabChip("Get Audio") {
            activeTab = Tab.GET_AUDIO
            updateTabStyles()
            refreshDownloadQueueUi()
            mainHandler.removeCallbacks(downloadPollRunnable)
            mainHandler.postDelayed(downloadPollRunnable, 900L)
        }

        tabRow.addView(tabLibraryBtn, LinearLayout.LayoutParams(0, dp(38), 1f))
        tabRow.addView(tabDownloadsBtn, LinearLayout.LayoutParams(0, dp(38), 1f))
        tabRow.addView(tabGetAudioBtn, LinearLayout.LayoutParams(0, dp(38), 1f))
        mainColumn.addView(tabRow, tabRowParams)

        // List Section (Library + Downloads)
        listSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val searchRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), 0, dp(14), dp(10))
        }

        searchInput = EditText(this).apply {
            hint = "Filter songs, artists, albums…"
            setHintTextColor(Color.argb(120, 255, 255, 255))
            setTextColor(Color.WHITE)
            textSize = 13.5f
            isSingleLine = true
            background = roundBg(Color.argb(20, 255, 255, 255), 16, Color.argb(36, 255, 255, 255))
            setPadding(dp(14), dp(10), dp(14), dp(10))
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                    searchQuery = s?.toString().orEmpty()
                    applyFilterAndSort()
                }
                override fun afterTextChanged(s: Editable?) {}
            })
        }
        searchRow.addView(searchInput, LinearLayout.LayoutParams(0, dp(42), 1f))

        sortChipBtn = TextView(this).apply {
            text = sortMode.label
            setTextColor(Color.WHITE)
            textSize = 12f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            background = roundBg(Color.argb(26, 255, 255, 255), 14)
            setPadding(dp(12), 0, dp(12), 0)
            setOnClickListener {
                val modes = LocalSortMode.values()
                sortMode = modes[(sortMode.ordinal + 1) % modes.size]
                text = sortMode.label
                applyFilterAndSort()
            }
        }
        val sortParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            dp(42)
        ).apply { marginStart = dp(8) }
        searchRow.addView(sortChipBtn, sortParams)
        listSection.addView(searchRow)

        val listFrame = FrameLayout(this)
        trackAdapter = LocalTrackAdapter()
        trackListView = ListView(this).apply {
            adapter = trackAdapter
            divider = null
            dividerHeight = dp(6)
            clipToPadding = false
            setPadding(dp(14), dp(2), dp(14), dp(96))
            setOnItemClickListener { _, _, position, _ ->
                if (position in displayedTracks.indices) {
                    playQueueAt(displayedTracks, position)
                }
            }
        }
        listFrame.addView(
            trackListView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        emptyStateLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(28), dp(28), dp(100))
            visibility = View.GONE
        }
        emptyTitleText = TextView(this).apply {
            text = "No local audio found"
            setTextColor(Color.WHITE)
            textSize = 17f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        emptyDescText = TextView(this).apply {
            text = "Allow audio access to scan your phone, or pick files directly."
            setTextColor(Color.argb(165, 255, 255, 255))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, dp(18))
        }
        grantPermBtn = Button(this).apply {
            text = "Grant Audio Access"
            setTextColor(Color.parseColor("#050915"))
            textSize = 13f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            isAllCaps = false
            background = roundBg(currentAccentColor, 999)
            setPadding(dp(22), dp(10), dp(22), dp(10))
            setOnClickListener { requestAudioPermission() }
        }
        pickFilesEmptyBtn = Button(this).apply {
            text = "Pick Audio Files"
            setTextColor(Color.WHITE)
            textSize = 13f
            isAllCaps = false
            background = roundBg(Color.argb(28, 255, 255, 255), 999)
            setPadding(dp(22), dp(10), dp(22), dp(10))
            setOnClickListener { pickAudioLauncher.launch(arrayOf("audio/*")) }
        }
        val emptyBtnParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            dp(44)
        ).apply { topMargin = dp(10) }

        emptyStateLayout.addView(emptyTitleText)
        emptyStateLayout.addView(emptyDescText)
        emptyStateLayout.addView(grantPermBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)))
        emptyStateLayout.addView(pickFilesEmptyBtn, emptyBtnParams)
        listFrame.addView(
            emptyStateLayout,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        listSection.addView(
            listFrame,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )
        mainColumn.addView(
            listSection,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )

        // Downloader Section (Direct Audio File Links via Android DownloadManager)
        downloaderSection = buildDownloaderSection()
        downloaderSection.visibility = View.GONE
        mainColumn.addView(
            downloaderSection,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )

        rootContainer.addView(
            mainColumn,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        // Docked Mini-Player
        miniPlayerBar = buildMiniPlayer()
        val miniParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        ).apply {
            setMargins(dp(12), 0, dp(12), dp(12))
        }
        rootContainer.addView(miniPlayerBar, miniParams)

        // Full Now-Playing Vinyl Overlay
        fullPlayerOverlay = buildFullPlayerOverlay()
        fullPlayerOverlay.visibility = View.GONE
        rootContainer.addView(
            fullPlayerOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(rootContainer)
        updateTabStyles()
    }

    private fun buildDownloaderSection(): ScrollView {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            setPadding(dp(14), dp(2), dp(14), dp(104))
        }
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundBg(Color.argb(18, 255, 255, 255), 20, Color.argb(32, 255, 255, 255))
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }

        val cardTitle = TextView(this).apply {
            text = "Direct Audio Downloader"
            setTextColor(Color.WHITE)
            textSize = 16f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        val cardDesc = TextView(this).apply {
            text = "Uses Android's built-in DownloadManager (zero bloat). Save direct .mp3, .m4a, .flac, .wav, .ogg, .aac, or .opus links to Music/7K Music."
            setTextColor(Color.argb(165, 255, 255, 255))
            textSize = 12.5f
            setPadding(0, dp(4), 0, dp(14))
        }

        urlInput = EditText(this).apply {
            hint = "https://example.com/track.mp3"
            setHintTextColor(Color.argb(110, 255, 255, 255))
            setTextColor(Color.WHITE)
            textSize = 13.5f
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
            background = roundBg(Color.argb(26, 0, 0, 0), 14, Color.argb(40, 255, 255, 255))
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }

        titleInput = EditText(this).apply {
            hint = "Track name (optional)"
            setHintTextColor(Color.argb(110, 255, 255, 255))
            setTextColor(Color.WHITE)
            textSize = 13.5f
            isSingleLine = true
            background = roundBg(Color.argb(26, 0, 0, 0), 14, Color.argb(40, 255, 255, 255))
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        val titleParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(10) }

        downloadBtn = Button(this).apply {
            text = "Save to Local Library"
            setTextColor(Color.parseColor("#050915"))
            textSize = 13.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            isAllCaps = false
            background = roundBg(currentAccentColor, 999)
            setOnClickListener { handleStartDownload() }
        }
        val btnParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(46)
        ).apply { topMargin = dp(14) }

        downloadStatusText = TextView(this).apply {
            text = ""
            setTextColor(Color.argb(180, 255, 255, 255))
            textSize = 12f
            setPadding(0, dp(10), 0, 0)
            visibility = View.GONE
        }

        val noteText = TextView(this).apply {
            text = "Tip: Works with royalty-free & Creative Commons audio, podcasts, and your own hosted music files. YouTube/streaming page ripping isn't included."
            setTextColor(Color.argb(125, 255, 255, 255))
            textSize = 11.5f
            setPadding(0, dp(12), 0, 0)
        }

        card.addView(cardTitle)
        card.addView(cardDesc)
        card.addView(urlInput)
        card.addView(titleInput, titleParams)
        card.addView(downloadBtn, btnParams)
        card.addView(downloadStatusText)
        card.addView(noteText)
        col.addView(card)

        // Queue Header
        val queueHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(4), dp(20), dp(4), dp(8))
        }
        val queueTitle = TextView(this).apply {
            text = "Recent Downloads"
            setTextColor(Color.WHITE)
            textSize = 15f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        val clearBtn = TextView(this).apply {
            text = "Clear done"
            setTextColor(Color.argb(160, 255, 255, 255))
            textSize = 12f
            setPadding(dp(10), dp(6), dp(10), dp(6))
            setOnClickListener {
                AudioDownloadHelper.clearCompletedEntries(this@LocalPlayerActivity)
                refreshDownloadQueueUi()
            }
        }
        queueHeader.addView(
            queueTitle,
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        )
        queueHeader.addView(clearBtn)
        col.addView(queueHeader)

        downloadsQueueContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        col.addView(downloadsQueueContainer)

        scroll.addView(col)
        return scroll
    }

    private fun buildMiniPlayer(): LinearLayout {
        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundBg(Color.argb(232, 13, 18, 32), 20, Color.argb(72, 255, 255, 255))
            visibility = View.GONE
            elevation = dp(12).toFloat()
            setOnClickListener { showFullPlayer() }
        }

        miniProgressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000
            progress = 0
            progressTintList = ColorStateList.valueOf(currentAccentColor)
            progressBackgroundTintList = ColorStateList.valueOf(Color.argb(36, 255, 255, 255))
        }
        outer.addView(
            miniProgressBar,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3))
        )

        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(8), dp(8), dp(8))
        }

        miniArtView = ImageView(this).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setImageResource(R.mipmap.ic_launcher_round)
            clipToOutline = true
            outlineProvider = roundedOutline(dp(10).toFloat())
        }
        row.addView(miniArtView, LinearLayout.LayoutParams(dp(44), dp(44)))

        val textCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), 0, dp(8), 0)
        }
        miniTitleView = TextView(this).apply {
            text = ""
            setTextColor(Color.WHITE)
            textSize = 13.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        miniArtistView = TextView(this).apply {
            text = ""
            setTextColor(Color.argb(170, 255, 255, 255))
            textSize = 11.5f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        textCol.addView(miniTitleView)
        textCol.addView(miniArtistView)
        row.addView(
            textCol,
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        )

        miniPlayPauseBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_play)
            background = roundBg(currentAccentColor, 999)
            imageTintList = ColorStateList.valueOf(Color.parseColor("#050915"))
            contentDescription = "Play or pause"
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_TOGGLE) }
        }
        row.addView(miniPlayPauseBtn, LinearLayout.LayoutParams(dp(40), dp(40)))

        miniNextBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_next)
            background = null
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            contentDescription = "Next track"
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_NEXT) }
        }
        row.addView(miniNextBtn, LinearLayout.LayoutParams(dp(40), dp(40)))

        outer.addView(row)
        return outer
    }

    private fun buildFullPlayerOverlay(): LinearLayout {
        val overlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.parseColor("#050915"))
            setPadding(dp(20), dp(18), dp(20), dp(28))
            isClickable = true
            isFocusable = true
        }

        // Header
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val closeBtn = TextView(this).apply {
            text = "Close"
            setTextColor(Color.argb(215, 255, 255, 255))
            textSize = 13f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            background = roundBg(Color.argb(30, 255, 255, 255), 999)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            setOnClickListener { hideFullPlayer() }
        }
        val badge = TextView(this).apply {
            text = "OFFLINE VINYL"
            setTextColor(Color.argb(170, 255, 255, 255))
            textSize = 11f
            letterSpacing = 0.14f
            gravity = Gravity.CENTER
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        top.addView(closeBtn)
        top.addView(badge, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val spacer = View(this)
        top.addView(spacer, LinearLayout.LayoutParams(dp(64), dp(1)))
        overlay.addView(
            top,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        // Spinning vinyl record stage
        val discHolder = FrameLayout(this).apply {
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_TOGGLE) }
        }
        fullVinylView = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            setImageBitmap(VinylArtworkRenderer.renderDefaultLogoDisc(this@LocalPlayerActivity))
        }
        val discDim = (resources.displayMetrics.widthPixels * 0.72f).toInt().coerceIn(dp(220), dp(310))
        discHolder.addView(
            fullVinylView,
            FrameLayout.LayoutParams(discDim, discDim, Gravity.CENTER)
        )
        overlay.addView(
            discHolder,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )

        // Track metadata
        fullTitleView = TextView(this).apply {
            text = "Select a track"
            setTextColor(Color.WHITE)
            textSize = 22f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
        }
        fullArtistView = TextView(this).apply {
            text = ""
            setTextColor(Color.argb(190, 255, 255, 255))
            textSize = 14f
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(4), 0, 0)
        }
        fullAlbumView = TextView(this).apply {
            text = ""
            setTextColor(Color.argb(120, 255, 255, 255))
            textSize = 12f
            gravity = Gravity.CENTER
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(2), 0, dp(16))
        }
        overlay.addView(fullTitleView)
        overlay.addView(fullArtistView)
        overlay.addView(fullAlbumView)

        // Scrubber
        fullSeekBar = SeekBar(this).apply {
            max = 1000
            progressTintList = ColorStateList.valueOf(currentAccentColor)
            thumbTintList = ColorStateList.valueOf(Color.WHITE)
            progressBackgroundTintList = ColorStateList.valueOf(Color.argb(55, 255, 255, 255))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser && currentDurationMs > 0L) {
                        val previewMs = (progress / 1000.0 * currentDurationMs).toLong()
                        fullElapsedText.text = LocalAudioRepository.formatDuration(previewMs)
                    }
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {
                    isSeekingUser = true
                }
                override fun onStopTrackingTouch(sb: SeekBar?) {
                    isSeekingUser = false
                    if (currentDurationMs > 0L && sb != null) {
                        val targetMs = (sb.progress / 1000.0 * currentDurationMs).toLong()
                        currentPositionMs = targetMs
                        val i = Intent(this@LocalPlayerActivity, MediaPlaybackService::class.java).apply {
                            action = MediaPlaybackService.ACTION_LOCAL_SEEK
                            putExtra(MediaPlaybackService.EXTRA_LOCAL_SEEK_MS, targetMs)
                        }
                        startService(i)
                    }
                }
            })
        }
        overlay.addView(
            fullSeekBar,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        val timeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(4), dp(2), dp(4), dp(14))
        }
        fullElapsedText = TextView(this).apply {
            text = "0:00"
            setTextColor(Color.argb(175, 255, 255, 255))
            textSize = 11.5f
        }
        fullDurationText = TextView(this).apply {
            text = "0:00"
            setTextColor(Color.argb(175, 255, 255, 255))
            textSize = 11.5f
            gravity = Gravity.END
        }
        timeRow.addView(fullElapsedText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        timeRow.addView(fullDurationText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        overlay.addView(
            timeRow,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        )

        // Transport Controls
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        fullShuffleBtn = TextView(this).apply {
            text = "SHF"
            textSize = 11f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setTextColor(Color.argb(150, 255, 255, 255))
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_LOCAL_TOGGLE_SHUFFLE) }
        }
        val prevBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_previous)
            background = roundBg(Color.argb(26, 255, 255, 255), 999)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_PREVIOUS) }
        }
        fullPlayPauseBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_play)
            background = roundBg(currentAccentColor, 999)
            imageTintList = ColorStateList.valueOf(Color.parseColor("#050915"))
            setPadding(dp(14), dp(14), dp(14), dp(14))
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_TOGGLE) }
        }
        val nextBtn = ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_media_next)
            background = roundBg(Color.argb(26, 255, 255, 255), 999)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_NEXT) }
        }
        fullRepeatBtn = TextView(this).apply {
            text = "RPT"
            textSize = 11f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setTextColor(Color.argb(150, 255, 255, 255))
            setOnClickListener { sendServiceAction(MediaPlaybackService.ACTION_LOCAL_CYCLE_REPEAT) }
        }

        val sideBtnParams = LinearLayout.LayoutParams(dp(48), dp(48))
        val prevParams = LinearLayout.LayoutParams(dp(54), dp(54)).apply { marginStart = dp(10) }
        val playParams = LinearLayout.LayoutParams(dp(70), dp(70)).apply {
            marginStart = dp(16)
            marginEnd = dp(16)
        }
        val nextParams = LinearLayout.LayoutParams(dp(54), dp(54)).apply { marginEnd = dp(10) }

        controls.addView(fullShuffleBtn, sideBtnParams)
        controls.addView(prevBtn, prevParams)
        controls.addView(fullPlayPauseBtn, playParams)
        controls.addView(nextBtn, nextParams)
        controls.addView(fullRepeatBtn, sideBtnParams)
        overlay.addView(controls)

        vinylSpinAnimator = ObjectAnimator.ofFloat(fullVinylView, View.ROTATION, 0f, 360f).apply {
            duration = 9500L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
        }

        return overlay
    }

    private fun makeTabChip(label: String, onClick: () -> Unit): TextView {
        return TextView(this).apply {
            text = label
            textSize = 12f
            gravity = Gravity.CENTER
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            setOnClickListener { onClick() }
        }
    }

    private fun updateTabStyles() {
        val activeMap = listOf(
            tabLibraryBtn to (activeTab == Tab.LIBRARY),
            tabDownloadsBtn to (activeTab == Tab.DOWNLOADS),
            tabGetAudioBtn to (activeTab == Tab.GET_AUDIO)
        )
        for ((view, isActive) in activeMap) {
            if (isActive) {
                view.background = roundBg(currentAccentColor, 999)
                view.setTextColor(Color.parseColor("#050915"))
            } else {
                view.background = null
                view.setTextColor(Color.argb(175, 255, 255, 255))
            }
        }

        val showList = activeTab != Tab.GET_AUDIO
        listSection.visibility = if (showList) View.VISIBLE else View.GONE
        downloaderSection.visibility = if (showList) View.GONE else View.VISIBLE
    }

    private fun applyDynamicTheme() {
        val r = Color.red(currentAccentColor)
        val g = Color.green(currentAccentColor)
        val b = Color.blue(currentAccentColor)

        headerBgView.background = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.argb(85, r, g, b),
                Color.parseColor("#070D1F"),
                Color.parseColor("#050915")
            )
        )

        fullPlayerOverlay.background = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.argb(255, (r * 0.42f).toInt(), (g * 0.42f).toInt(), (b * 0.42f).toInt()),
                Color.parseColor("#070C18"),
                Color.parseColor("#04070F")
            )
        )

        miniProgressBar.progressTintList = ColorStateList.valueOf(currentAccentColor)
        miniPlayPauseBtn.background = roundBg(currentAccentColor, 999)
        fullPlayPauseBtn.background = roundBg(currentAccentColor, 999)
        fullSeekBar.progressTintList = ColorStateList.valueOf(currentAccentColor)
        grantPermBtn.background = roundBg(currentAccentColor, 999)
        downloadBtn.background = roundBg(currentAccentColor, 999)

        updateTabStyles()
        trackAdapter.notifyDataSetChanged()
    }

    private fun loadTracksAsync() {
        ioExecutor.execute {
            val loaded = LocalAudioRepository.getAllTracks(this)
            mainHandler.post {
                allTracks = loaded
                applyFilterAndSort()
            }
        }
    }

    private fun applyFilterAndSort() {
        val base = when (activeTab) {
            Tab.LIBRARY -> allTracks
            Tab.DOWNLOADS -> allTracks.filter { it.isAppDownload }
            Tab.GET_AUDIO -> emptyList()
        }

        val q = searchQuery.trim().lowercase()
        val filtered = if (q.isBlank()) {
            base
        } else {
            base.filter {
                it.title.lowercase().contains(q) ||
                    it.artist.lowercase().contains(q) ||
                    it.album.lowercase().contains(q)
            }
        }

        displayedTracks = LocalAudioRepository.sortTracks(filtered, sortMode)
        trackAdapter.notifyDataSetChanged()

        val dlCount = allTracks.count { it.isAppDownload }
        trackCountText.text = when (activeTab) {
            Tab.LIBRARY -> "${allTracks.size} tracks on device"
            Tab.DOWNLOADS -> "$dlCount saved in Music/7K Music"
            Tab.GET_AUDIO -> "Direct audio URL downloader"
        }

        val showEmpty = displayedTracks.isEmpty() && activeTab != Tab.GET_AUDIO
        emptyStateLayout.visibility = if (showEmpty) View.VISIBLE else View.GONE
        trackListView.visibility = if (showEmpty) View.GONE else View.VISIBLE

        if (showEmpty) {
            val hasPerm = hasAudioReadPermission()
            if (!hasPerm && activeTab == Tab.LIBRARY) {
                emptyTitleText.text = "Allow Audio Access"
                emptyDescText.text = "Grant permission to browse your phone's music library, or pick individual audio files below."
                grantPermBtn.visibility = View.VISIBLE
            } else if (activeTab == Tab.DOWNLOADS) {
                emptyTitleText.text = "No 7K Downloads yet"
                emptyDescText.text = "Open the Get Audio tab to save direct audio links straight to Music/7K Music."
                grantPermBtn.visibility = View.GONE
            } else if (searchQuery.isNotBlank()) {
                emptyTitleText.text = "No matching tracks"
                emptyDescText.text = "Try a different song title or artist."
                grantPermBtn.visibility = View.GONE
            } else {
                emptyTitleText.text = "No audio files found"
                emptyDescText.text = "Add audio files using + Files or save tracks from the Get Audio tab."
                grantPermBtn.visibility = View.GONE
            }
        }
    }

    private fun playQueueAt(queue: List<LocalTrack>, index: Int) {
        if (queue.isEmpty() || index !in queue.indices) return
        LocalPlaybackStateHolder.queue = queue
        val intent = Intent(this, MediaPlaybackService::class.java).apply {
            action = MediaPlaybackService.ACTION_LOCAL_PLAY_INDEX
            putExtra(MediaPlaybackService.EXTRA_LOCAL_INDEX, index)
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

    private fun sendServiceAction(actionName: String) {
        val intent = Intent(this, MediaPlaybackService::class.java).setAction(actionName)
        try {
            startService(intent)
        } catch (_: Exception) {
        }
    }

    private fun syncFromHolderIfActive() {
        val track = LocalPlaybackStateHolder.currentTrack ?: return
        if (!LocalPlaybackStateHolder.isLocalMode) return
        currentTrackId = track.id
        isPlaying = LocalPlaybackStateHolder.isPlaying
        currentDurationMs = LocalPlaybackStateHolder.durationMs
        currentPositionMs = LocalPlaybackStateHolder.positionMs
        shuffleEnabled = LocalPlaybackStateHolder.shuffleEnabled
        repeatMode = LocalPlaybackStateHolder.repeatMode
        currentAccentColor = LocalPlaybackStateHolder.accentColor
        applyDynamicTheme()
        updatePlaybackUi(track.title, track.artist, track.album, true)
    }

    private fun updatePlaybackUi(title: String, artist: String, album: String, trackChanged: Boolean) {
        val hasLocal = LocalPlaybackStateHolder.isLocalMode && currentTrackId.isNotBlank()
        miniPlayerBar.visibility = if (hasLocal) View.VISIBLE else View.GONE
        if (!hasLocal) {
            pauseVinylSpin()
            return
        }

        miniTitleView.text = title
        miniArtistView.text = artist
        fullTitleView.text = title
        fullArtistView.text = artist
        fullAlbumView.text = album

        val playIcon = if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        miniPlayPauseBtn.setImageResource(playIcon)
        fullPlayPauseBtn.setImageResource(playIcon)

        val progress = if (currentDurationMs > 0L) {
            ((currentPositionMs.toDouble() / currentDurationMs.toDouble()) * 1000.0).toInt().coerceIn(0, 1000)
        } else {
            0
        }
        miniProgressBar.progress = progress
        if (!isSeekingUser) {
            fullSeekBar.progress = progress
            fullElapsedText.text = LocalAudioRepository.formatDuration(currentPositionMs)
        }
        fullDurationText.text = LocalAudioRepository.formatDuration(currentDurationMs)

        fullShuffleBtn.setTextColor(
            if (shuffleEnabled) currentAccentColor else Color.argb(135, 255, 255, 255)
        )
        fullRepeatBtn.text = when (repeatMode) {
            LocalPlaybackStateHolder.REPEAT_ONE -> "RPT 1"
            LocalPlaybackStateHolder.REPEAT_ALL -> "RPT ALL"
            else -> "RPT"
        }
        fullRepeatBtn.setTextColor(
            if (repeatMode != LocalPlaybackStateHolder.REPEAT_OFF) currentAccentColor
            else Color.argb(135, 255, 255, 255)
        )

        if (isPlaying) startVinylSpin() else pauseVinylSpin()

        if (trackChanged || lastFullArtTrackId != currentTrackId) {
            lastFullArtTrackId = currentTrackId
            trackAdapter.notifyDataSetChanged()
            val track = LocalPlaybackStateHolder.currentTrack
            if (track != null) {
                ioExecutor.execute {
                    val bmp = LocalAudioRepository.loadAlbumArt(this, track, 512)
                    val disc = if (bmp != null) {
                        VinylArtworkRenderer.renderTransparentVinylDisc(bmp, 480)
                    } else {
                        VinylArtworkRenderer.renderDefaultLogoDisc(this)
                    }
                    mainHandler.post {
                        if (currentTrackId != track.id) return@post
                        if (bmp != null) {
                            miniArtView.setImageBitmap(bmp)
                        } else {
                            miniArtView.setImageResource(R.mipmap.ic_launcher_round)
                        }
                        fullVinylView.setImageBitmap(disc)
                    }
                }
            }
        }
    }

    private fun showFullPlayer() {
        fullPlayerOverlay.alpha = 0f
        fullPlayerOverlay.visibility = View.VISIBLE
        fullPlayerOverlay.animate().alpha(1f).setDuration(220L).start()
    }

    private fun hideFullPlayer() {
        fullPlayerOverlay.animate()
            .alpha(0f)
            .setDuration(180L)
            .withEndAction { fullPlayerOverlay.visibility = View.GONE }
            .start()
    }

    private fun startVinylSpin() {
        val anim = vinylSpinAnimator ?: return
        if (!anim.isStarted) {
            anim.start()
        } else if (anim.isPaused) {
            anim.resume()
        }
    }

    private fun pauseVinylSpin() {
        val anim = vinylSpinAnimator ?: return
        if (anim.isRunning) {
            anim.pause()
        }
    }

    private fun handleStartDownload() {
        val url = urlInput.text?.toString().orEmpty()
        val title = titleInput.text?.toString().orEmpty()

        // Android 9 and lower need legacy storage write permission for public Music folder
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            audioPermLauncher.launch(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE))
            downloadStatusText.text = "Grant storage permission, then tap Save again."
            downloadStatusText.setTextColor(Color.parseColor("#FCD34D"))
            downloadStatusText.visibility = View.VISIBLE
            return
        }

        when (val res = AudioDownloadHelper.enqueueDirectAudioDownload(this, url, title)) {
            is EnqueueDownloadResult.Success -> {
                urlInput.setText("")
                titleInput.setText("")
                downloadStatusText.text = "Downloading ${res.fileName} to Music/7K Music…"
                downloadStatusText.setTextColor(currentAccentColor)
                downloadStatusText.visibility = View.VISIBLE
                refreshDownloadQueueUi()
                mainHandler.removeCallbacks(downloadPollRunnable)
                mainHandler.postDelayed(downloadPollRunnable, 900L)
            }
            is EnqueueDownloadResult.Error -> {
                downloadStatusText.text = res.message
                downloadStatusText.setTextColor(Color.parseColor("#FCA5A5"))
                downloadStatusText.visibility = View.VISIBLE
            }
        }
    }

    private fun refreshDownloadQueueUi() {
        downloadEntries = AudioDownloadHelper.getTrackedDownloads(this)
        downloadsQueueContainer.removeAllViews()

        if (downloadEntries.isEmpty()) {
            val empty = TextView(this).apply {
                text = "No downloads yet."
                setTextColor(Color.argb(125, 255, 255, 255))
                textSize = 12.5f
                setPadding(dp(4), dp(4), dp(4), dp(4))
            }
            downloadsQueueContainer.addView(empty)
            return
        }

        for (entry in downloadEntries) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = roundBg(Color.argb(16, 255, 255, 255), 14)
                setPadding(dp(14), dp(12), dp(10), dp(12))
            }
            val rowParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(8) }

            val info = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
            }
            val titleTv = TextView(this).apply {
                text = entry.title
                setTextColor(Color.WHITE)
                textSize = 13.5f
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }
            val statusLabel = when (entry.status) {
                DownloadManager.STATUS_SUCCESSFUL -> "Saved · ${entry.fileName}"
                DownloadManager.STATUS_RUNNING -> {
                    val pct = if (entry.bytesTotal > 0L) {
                        "${((entry.bytesDownloaded * 100) / entry.bytesTotal).coerceIn(0, 100)}%"
                    } else {
                        LocalAudioRepository.formatFileSize(entry.bytesDownloaded)
                    }
                    "Downloading $pct"
                }
                DownloadManager.STATUS_PENDING -> "Queued…"
                DownloadManager.STATUS_PAUSED -> "Paused"
                else -> "Failed — tap X to remove"
            }
            val subTv = TextView(this).apply {
                text = statusLabel
                setTextColor(
                    if (entry.status == DownloadManager.STATUS_SUCCESSFUL) currentAccentColor
                    else if (entry.status == DownloadManager.STATUS_FAILED) Color.parseColor("#FCA5A5")
                    else Color.argb(155, 255, 255, 255)
                )
                textSize = 11.5f
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }
            info.addView(titleTv)
            info.addView(subTv)
            row.addView(info, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))

            val removeBtn = TextView(this).apply {
                text = "×"
                setTextColor(Color.argb(165, 255, 255, 255))
                textSize = 18f
                gravity = Gravity.CENTER
                setPadding(dp(10), dp(2), dp(10), dp(2))
                setOnClickListener {
                    AudioDownloadHelper.removeEntry(this@LocalPlayerActivity, entry.downloadId)
                    refreshDownloadQueueUi()
                }
            }
            row.addView(removeBtn)
            downloadsQueueContainer.addView(row, rowParams)
        }
    }

    private fun scanDownloadsFolder() {
        try {
            @Suppress("DEPRECATION")
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC),
                LocalAudioRepository.DOWNLOAD_SUBFOLDER
            )
            if (dir.exists() && dir.isDirectory) {
                val paths = dir.listFiles()?.filter { it.isFile }?.map { it.absolutePath }?.toTypedArray()
                if (!paths.isNullOrEmpty()) {
                    MediaScannerConnection.scanFile(this, paths, null) { _, _ ->
                        mainHandler.post { loadTracksAsync() }
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun hasAudioReadPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) ==
                PackageManager.PERMISSION_GRANTED
        }
    }

    private fun requestAudioPermission() {
        val perms = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(Manifest.permission.READ_MEDIA_AUDIO)
        } else if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            arrayOf(
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            )
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        audioPermLauncher.launch(perms)
    }

    private fun confirmDeleteTrack(track: LocalTrack) {
        val verb = if (track.isSafImport) "Remove" else "Delete"
        AlertDialog.Builder(this)
            .setTitle("$verb Track")
            .setMessage("$verb \"${track.title}\"?")
            .setNegativeButton("Cancel", null)
            .setPositiveButton(verb) { _, _ ->
                val ok = LocalAudioRepository.deleteTrack(this, track)
                if (ok) {
                    loadTracksAsync()
                    Toast.makeText(this, "Removed", Toast.LENGTH_SHORT).show()
                } else {
                    Toast.makeText(this, "Could not remove this file", Toast.LENGTH_SHORT).show()
                }
            }
            .show()
    }

    private fun roundBg(fillColor: Int, radiusDp: Int, strokeColor: Int = 0): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = if (radiusDp >= 999) 999f else dp(radiusDp).toFloat()
            setColor(fillColor)
            if (strokeColor != 0) {
                setStroke(dp(1), strokeColor)
            }
        }
    }

    private fun roundedOutline(radiusPx: Float): ViewOutlineProvider {
        return object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, radiusPx)
            }
        }
    }

    private inner class LocalTrackAdapter : BaseAdapter() {
        override fun getCount(): Int = displayedTracks.size
        override fun getItem(position: Int): LocalTrack = displayedTracks[position]
        override fun getItemId(position: Int): Long = displayedTracks[position].id.hashCode().toLong()

        override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
            val track = getItem(position)
            val holder: RowHolder
            val rowView: View

            if (convertView == null) {
                val row = LinearLayout(this@LocalPlayerActivity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(dp(10), dp(10), dp(10), dp(10))
                }
                val artView = ImageView(this@LocalPlayerActivity).apply {
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    clipToOutline = true
                    outlineProvider = roundedOutline(dp(10).toFloat())
                }
                row.addView(artView, LinearLayout.LayoutParams(dp(48), dp(48)))

                val textCol = LinearLayout(this@LocalPlayerActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(12), 0, dp(8), 0)
                }
                val titleTv = TextView(this@LocalPlayerActivity).apply {
                    textSize = 14f
                    typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                }
                val subTv = TextView(this@LocalPlayerActivity).apply {
                    textSize = 11.5f
                    maxLines = 1
                    ellipsize = TextUtils.TruncateAt.END
                }
                textCol.addView(titleTv)
                textCol.addView(subTv)
                row.addView(
                    textCol,
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                )

                val actionBtn = TextView(this@LocalPlayerActivity).apply {
                    text = "×"
                    textSize = 18f
                    gravity = Gravity.CENTER
                    setTextColor(Color.argb(135, 255, 255, 255))
                    setPadding(dp(10), dp(4), dp(10), dp(4))
                }
                row.addView(actionBtn)

                holder = RowHolder(row, artView, titleTv, subTv, actionBtn)
                row.tag = holder
                rowView = row
            } else {
                holder = convertView.tag as RowHolder
                rowView = convertView
            }

            val isActive = track.id == currentTrackId && LocalPlaybackStateHolder.isLocalMode
            holder.root.background = if (isActive) {
                roundBg(
                    Color.argb(42, Color.red(currentAccentColor), Color.green(currentAccentColor), Color.blue(currentAccentColor)),
                    14,
                    Color.argb(110, Color.red(currentAccentColor), Color.green(currentAccentColor), Color.blue(currentAccentColor))
                )
            } else {
                roundBg(Color.argb(14, 255, 255, 255), 14)
            }

            holder.titleTv.text = track.title
            holder.titleTv.setTextColor(if (isActive) currentAccentColor else Color.WHITE)

            val parts = mutableListOf(track.artist)
            if (track.durationMs > 0L) parts.add(LocalAudioRepository.formatDuration(track.durationMs))
            if (track.isAppDownload) parts.add("7K")
            else if (track.isSafImport) parts.add("File")
            holder.subTv.text = parts.joinToString(" · ")
            holder.subTv.setTextColor(Color.argb(150, 255, 255, 255))

            if (track.isAppDownload || track.isSafImport) {
                holder.actionBtn.visibility = View.VISIBLE
                holder.actionBtn.setOnClickListener { confirmDeleteTrack(track) }
            } else {
                holder.actionBtn.visibility = View.GONE
            }

            holder.artView.tag = track.id
            holder.artView.setImageResource(R.mipmap.ic_launcher_round)
            if (!ioExecutor.isShutdown) {
                ioExecutor.execute {
                    val bmp: Bitmap? = LocalAudioRepository.loadAlbumArt(this@LocalPlayerActivity, track, 160)
                    if (bmp != null) {
                        mainHandler.post {
                            if (holder.artView.tag == track.id) {
                                holder.artView.setImageBitmap(bmp)
                            }
                        }
                    }
                }
            }

            return rowView
        }
    }

    private data class RowHolder(
        val root: LinearLayout,
        val artView: ImageView,
        val titleTv: TextView,
        val subTv: TextView,
        val actionBtn: TextView
    )

    override fun onResume() {
        super.onResume()
        syncFromHolderIfActive()
        loadTracksAsync()
        if (activeTab == Tab.GET_AUDIO) {
            refreshDownloadQueueUi()
            mainHandler.removeCallbacks(downloadPollRunnable)
            mainHandler.postDelayed(downloadPollRunnable, 900L)
        }
    }

    override fun onPause() {
        mainHandler.removeCallbacks(downloadPollRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        vinylSpinAnimator?.cancel()
        mainHandler.removeCallbacksAndMessages(null)
        try {
            unregisterReceiver(localStateReceiver)
        } catch (_: Exception) {
        }
        try {
            unregisterReceiver(downloadCompleteReceiver)
        } catch (_: Exception) {
        }
        ioExecutor.shutdownNow()
        super.onDestroy()
    }
}
