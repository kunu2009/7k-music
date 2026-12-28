package com.music7k.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.media.app.NotificationCompat.MediaStyle
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.random.Random

/**
 * In-process shared holder for the active local queue to avoid Binder size limits
 * on devices with large music libraries.
 */
object LocalPlaybackStateHolder {
    @Volatile
    var queue: List<LocalTrack> = emptyList()

    @Volatile
    var currentIndex: Int = -1

    @Volatile
    var currentTrack: LocalTrack? = null

    @Volatile
    var isLocalMode: Boolean = false

    @Volatile
    var isPlaying: Boolean = false

    @Volatile
    var positionMs: Long = 0L

    @Volatile
    var durationMs: Long = 0L

    @Volatile
    var shuffleEnabled: Boolean = false

    @Volatile
    var repeatMode: Int = REPEAT_OFF // 0 = off, 1 = all, 2 = one

    @Volatile
    var accentColor: Int = Color.parseColor("#1D4ED8")

    const val REPEAT_OFF = 0
    const val REPEAT_ALL = 1
    const val REPEAT_ONE = 2
}

class MediaPlaybackService : Service() {

    companion object {
        const val CHANNEL_ID = "7k_music_playback"
        const val NOTIFICATION_ID = 7001

        // Existing WebView sync actions
        const val ACTION_SYNC_STATE = "com.music7k.app.ACTION_SYNC_STATE"
        const val ACTION_PLAY = "com.music7k.app.ACTION_PLAY"
        const val ACTION_PAUSE = "com.music7k.app.ACTION_PAUSE"
        const val ACTION_TOGGLE = "com.music7k.app.ACTION_TOGGLE"
        const val ACTION_NEXT = "com.music7k.app.ACTION_NEXT"
        const val ACTION_PREVIOUS = "com.music7k.app.ACTION_PREVIOUS"
        const val ACTION_STOP = "com.music7k.app.ACTION_STOP"
        const val ACTION_REFRESH_NOTIFICATION = "com.music7k.app.ACTION_REFRESH_NOTIFICATION"

        // Native local playback actions
        const val ACTION_LOCAL_PLAY_INDEX = "com.music7k.app.ACTION_LOCAL_PLAY_INDEX"
        const val ACTION_LOCAL_SEEK = "com.music7k.app.ACTION_LOCAL_SEEK"
        const val ACTION_LOCAL_TOGGLE_SHUFFLE = "com.music7k.app.ACTION_LOCAL_TOGGLE_SHUFFLE"
        const val ACTION_LOCAL_CYCLE_REPEAT = "com.music7k.app.ACTION_LOCAL_CYCLE_REPEAT"
        const val ACTION_LOCAL_QUERY_STATE = "com.music7k.app.ACTION_LOCAL_QUERY_STATE"

        const val BROADCAST_WEB_COMMAND = "com.music7k.app.BROADCAST_WEB_COMMAND"
        const val BROADCAST_LOCAL_STATE = "com.music7k.app.BROADCAST_LOCAL_STATE"
        const val EXTRA_COMMAND = "command"
        const val EXTRA_VALUE = "value"

        const val EXTRA_VIDEO_ID = "videoId"
        const val EXTRA_TITLE = "title"
        const val EXTRA_ARTIST = "artist"
        const val EXTRA_ARTWORK_URL = "artworkUrl"
        const val EXTRA_IS_PLAYING = "isPlaying"
        const val EXTRA_DURATION_MS = "durationMs"
        const val EXTRA_POSITION_MS = "positionMs"

        const val EXTRA_LOCAL_INDEX = "localIndex"
        const val EXTRA_LOCAL_SEEK_MS = "localSeekMs"
        const val EXTRA_LOCAL_TRACK_ID = "localTrackId"
        const val EXTRA_LOCAL_ALBUM = "localAlbum"
        const val EXTRA_LOCAL_SHUFFLE = "localShuffle"
        const val EXTRA_LOCAL_REPEAT = "localRepeat"
        const val EXTRA_LOCAL_ACCENT = "localAccent"

        private const val SOURCE_WEB = 0
        private const val SOURCE_LOCAL = 1
    }

    private lateinit var notificationManager: NotificationManager
    private lateinit var audioManager: AudioManager
    private lateinit var mediaSession: MediaSessionCompat
    private var wakeLock: PowerManager.WakeLock? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var hasLocalAudioFocus = false
    private var resumeOnFocusGain = false

    private var sourceMode = SOURCE_WEB
    private var localPlayer: MediaPlayer? = null
    private var localPrepared = false

    private var currentVideoId = ""
    private var currentTitle = "7K Music"
    private var currentArtist = "Streaming"
    private var currentAlbum = "7K Music"
    private var currentArtworkUrl = ""
    private var currentBitmap: Bitmap? = null
    private var currentWidgetDiscBitmap: Bitmap? = null
    private var currentAccentColor: Int = Color.parseColor("#1D4ED8")
    private var isPlaying = false
    private var hasTrack = false
    private var isForegroundActive = false
    private var durationMs = 0L
    private var positionMs = 0L

    private val mainHandler = Handler(Looper.getMainLooper())
    private val imageExecutor = Executors.newSingleThreadExecutor()

    private val localProgressRunnable = object : Runnable {
        override fun run() {
            if (sourceMode == SOURCE_LOCAL && localPlayer != null && localPrepared) {
                try {
                    positionMs = localPlayer?.currentPosition?.toLong()?.coerceAtLeast(0L) ?: positionMs
                    durationMs = localPlayer?.duration?.toLong()?.coerceAtLeast(0L) ?: durationMs
                } catch (_: Exception) {
                }
                syncLocalHolder()
                updatePlaybackState()
                broadcastLocalState()
                syncHomeWidget()
                if (isPlaying) {
                    mainHandler.postDelayed(this, 600L)
                }
            }
        }
    }

    private val focusChangeListener = AudioManager.OnAudioFocusChangeListener { change ->
        if (sourceMode != SOURCE_LOCAL) return@OnAudioFocusChangeListener
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS -> {
                resumeOnFocusGain = false
                pauseLocalInternal()
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                resumeOnFocusGain = isPlaying
                pauseLocalInternal()
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                try {
                    localPlayer?.setVolume(0.25f, 0.25f)
                } catch (_: Exception) {
                }
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                try {
                    localPlayer?.setVolume(1.0f, 1.0f)
                } catch (_: Exception) {
                }
                if (resumeOnFocusGain) {
                    resumeOnFocusGain = false
                    resumeLocalInternal()
                }
            }
        }
    }

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && isPlaying) {
                if (sourceMode == SOURCE_LOCAL) {
                    pauseLocalInternal()
                } else {
                    dispatchWebCommand("pause", 0.0)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        createNotificationChannel()
        initMediaSession()
        initWakeLock()
        ContextCompat.registerReceiver(
            this,
            noisyReceiver,
            IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    private fun initWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "7KMusic::AudioPlaybackWakeLock").apply {
            setReferenceCounted(false)
        }
    }

    private fun initMediaSession() {
        mediaSession = MediaSessionCompat(this, "7KMusicSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    if (sourceMode == SOURCE_LOCAL) resumeLocalInternal()
                    else dispatchWebCommand("play", 0.0)
                }

                override fun onPause() {
                    if (sourceMode == SOURCE_LOCAL) pauseLocalInternal()
                    else dispatchWebCommand("pause", 0.0)
                }

                override fun onSkipToNext() {
                    if (sourceMode == SOURCE_LOCAL) skipLocal(1)
                    else dispatchWebCommand("next", 0.0)
                }

                override fun onSkipToPrevious() {
                    if (sourceMode == SOURCE_LOCAL) skipLocal(-1)
                    else dispatchWebCommand("previous", 0.0)
                }

                override fun onSeekTo(pos: Long) {
                    if (sourceMode == SOURCE_LOCAL) seekLocalInternal(pos)
                    else dispatchWebCommand("seekto", pos / 1000.0)
                }

                override fun onStop() {
                    if (sourceMode == SOURCE_LOCAL) {
                        releaseLocalPlayer()
                    } else {
                        dispatchWebCommand("pause", 0.0)
                    }
                    stopForegroundPlayback()
                }
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SYNC_STATE -> {
                val nextPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false)
                // Don't let passive WebView heartbeats interrupt active local playback.
                if (sourceMode == SOURCE_LOCAL && !nextPlaying) {
                    return START_STICKY
                }
                if (sourceMode == SOURCE_LOCAL && nextPlaying) {
                    releaseLocalPlayer()
                    sourceMode = SOURCE_WEB
                    LocalPlaybackStateHolder.isLocalMode = false
                    LocalPlaybackStateHolder.isPlaying = false
                    broadcastLocalState()
                }

                val videoId = intent.getStringExtra(EXTRA_VIDEO_ID) ?: currentVideoId
                val title = intent.getStringExtra(EXTRA_TITLE) ?: currentTitle
                val artist = intent.getStringExtra(EXTRA_ARTIST) ?: currentArtist
                val artworkUrl = intent.getStringExtra(EXTRA_ARTWORK_URL) ?: ""
                durationMs = intent.getLongExtra(EXTRA_DURATION_MS, durationMs).coerceAtLeast(0L)
                positionMs = intent.getLongExtra(EXTRA_POSITION_MS, positionMs).coerceAtLeast(0L)

                val trackChanged = videoId.isNotBlank() && videoId != currentVideoId
                currentVideoId = videoId
                currentTitle = title
                currentArtist = artist
                currentAlbum = "7K Music"
                isPlaying = nextPlaying
                hasTrack = true

                if (isPlaying) acquireWakeLock() else releaseWakeLock()

                if (trackChanged) {
                    currentBitmap = null
                    currentWidgetDiscBitmap = VinylArtworkRenderer.renderDefaultLogoDisc(this)
                }

                updatePlaybackState()
                updateMetadata()
                publishNotification()
                syncHomeWidget()

                if (trackChanged || (artworkUrl.isNotBlank() && artworkUrl != currentArtworkUrl)) {
                    currentArtworkUrl = artworkUrl
                    fetchArtworkAsync(videoId, artworkUrl)
                }
            }

            ACTION_LOCAL_PLAY_INDEX -> {
                val idx = intent.getIntExtra(EXTRA_LOCAL_INDEX, -1)
                playLocalTrackAtIndex(idx)
            }

            ACTION_LOCAL_SEEK -> {
                val seekPos = intent.getLongExtra(EXTRA_LOCAL_SEEK_MS, 0L)
                seekLocalInternal(seekPos)
            }

            ACTION_LOCAL_TOGGLE_SHUFFLE -> {
                LocalPlaybackStateHolder.shuffleEnabled = !LocalPlaybackStateHolder.shuffleEnabled
                broadcastLocalState()
            }

            ACTION_LOCAL_CYCLE_REPEAT -> {
                LocalPlaybackStateHolder.repeatMode = (LocalPlaybackStateHolder.repeatMode + 1) % 3
                broadcastLocalState()
            }

            ACTION_LOCAL_QUERY_STATE -> {
                syncLocalHolder()
                broadcastLocalState()
            }

            ACTION_REFRESH_NOTIFICATION -> {
                if (hasTrack) publishNotification()
            }

            ACTION_PLAY -> {
                if (sourceMode == SOURCE_LOCAL) {
                    resumeLocalInternal()
                } else {
                    isPlaying = true
                    acquireWakeLock()
                    updatePlaybackState()
                    publishNotification()
                    syncHomeWidget()
                    dispatchWebCommand("play", 0.0)
                }
            }

            ACTION_PAUSE -> {
                if (sourceMode == SOURCE_LOCAL) {
                    pauseLocalInternal()
                } else {
                    isPlaying = false
                    releaseWakeLock()
                    updatePlaybackState()
                    publishNotification()
                    syncHomeWidget()
                    dispatchWebCommand("pause", 0.0)
                }
            }

            ACTION_TOGGLE -> {
                if (sourceMode == SOURCE_LOCAL) {
                    if (isPlaying) pauseLocalInternal() else resumeLocalInternal()
                } else {
                    publishNotification()
                    dispatchWebCommand("toggle", 0.0)
                }
            }

            ACTION_NEXT -> {
                if (sourceMode == SOURCE_LOCAL) {
                    skipLocal(1)
                } else {
                    publishNotification()
                    dispatchWebCommand("next", 0.0)
                }
            }

            ACTION_PREVIOUS -> {
                if (sourceMode == SOURCE_LOCAL) {
                    skipLocal(-1)
                } else {
                    publishNotification()
                    dispatchWebCommand("previous", 0.0)
                }
            }

            ACTION_STOP -> {
                if (sourceMode == SOURCE_LOCAL) {
                    releaseLocalPlayer()
                } else {
                    dispatchWebCommand("pause", 0.0)
                }
                stopForegroundPlayback()
            }
        }
        return START_STICKY
    }

    // region Native Local Playback

    private fun playLocalTrackAtIndex(index: Int) {
        val queue = LocalPlaybackStateHolder.queue
        if (queue.isEmpty() || index !in queue.indices) return

        val track = queue[index]
        val switchingFromWeb = sourceMode != SOURCE_LOCAL
        if (switchingFromWeb) {
            dispatchWebCommand("pause", 0.0)
        }

        sourceMode = SOURCE_LOCAL
        LocalPlaybackStateHolder.isLocalMode = true
        LocalPlaybackStateHolder.currentIndex = index
        LocalPlaybackStateHolder.currentTrack = track

        currentVideoId = track.id
        currentTitle = track.title
        currentArtist = track.artist
        currentAlbum = track.album
        currentArtworkUrl = ""
        durationMs = track.durationMs.coerceAtLeast(0L)
        positionMs = 0L
        hasTrack = true
        isPlaying = false
        localPrepared = false

        mainHandler.removeCallbacks(localProgressRunnable)
        currentBitmap = null
        currentWidgetDiscBitmap = VinylArtworkRenderer.renderDefaultLogoDisc(this)
        currentAccentColor = Color.parseColor("#1D4ED8")

        syncLocalHolder()
        updatePlaybackState()
        updateMetadata()
        publishNotification()
        syncHomeWidget()
        broadcastLocalState()

        // Extract album art asynchronously
        loadLocalArtworkAsync(track)

        if (!requestLocalAudioFocus()) {
            return
        }

        try {
            localPlayer?.release()
        } catch (_: Exception) {
        }

        val player = MediaPlayer()
        localPlayer = player
        try {
            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)

            val filePath = track.contentUri.path
            if (track.contentUri.scheme == "file" && filePath != null) {
                player.setDataSource(filePath)
            } else {
                player.setDataSource(this, track.contentUri)
            }

            player.setOnPreparedListener { mp ->
                if (mp !== localPlayer || sourceMode != SOURCE_LOCAL) return@setOnPreparedListener
                localPrepared = true
                durationMs = mp.duration.toLong().coerceAtLeast(track.durationMs)
                positionMs = 0L
                mp.start()
                isPlaying = true
                acquireWakeLock()
                syncLocalHolder()
                updatePlaybackState()
                updateMetadata()
                publishNotification()
                syncHomeWidget()
                broadcastLocalState()
                mainHandler.removeCallbacks(localProgressRunnable)
                mainHandler.postDelayed(localProgressRunnable, 350L)
            }

            player.setOnCompletionListener { mp ->
                if (mp !== localPlayer || sourceMode != SOURCE_LOCAL) return@setOnCompletionListener
                handleLocalTrackCompleted()
            }

            player.setOnErrorListener { mp, _, _ ->
                if (mp !== localPlayer) return@setOnErrorListener true
                localPrepared = false
                isPlaying = false
                releaseWakeLock()
                syncLocalHolder()
                broadcastLocalState()
                true
            }

            player.prepareAsync()
        } catch (_: Exception) {
            localPrepared = false
            isPlaying = false
            releaseWakeLock()
            syncLocalHolder()
            broadcastLocalState()
        }
    }

    private fun handleLocalTrackCompleted() {
        val queue = LocalPlaybackStateHolder.queue
        if (queue.isEmpty()) return

        when (LocalPlaybackStateHolder.repeatMode) {
            LocalPlaybackStateHolder.REPEAT_ONE -> {
                playLocalTrackAtIndex(LocalPlaybackStateHolder.currentIndex)
            }
            LocalPlaybackStateHolder.REPEAT_ALL -> {
                skipLocal(1, wrapAround = true)
            }
            else -> {
                if (LocalPlaybackStateHolder.shuffleEnabled ||
                    LocalPlaybackStateHolder.currentIndex < queue.lastIndex
                ) {
                    skipLocal(1, wrapAround = false)
                } else {
                    isPlaying = false
                    positionMs = 0L
                    releaseWakeLock()
                    syncLocalHolder()
                    updatePlaybackState()
                    publishNotification()
                    syncHomeWidget()
                    broadcastLocalState()
                }
            }
        }
    }

    private fun skipLocal(delta: Int, wrapAround: Boolean = true) {
        val queue = LocalPlaybackStateHolder.queue
        if (queue.isEmpty()) return

        val curIdx = LocalPlaybackStateHolder.currentIndex.coerceIn(0, queue.lastIndex)
        if (delta < 0 && positionMs > 3500L) {
            seekLocalInternal(0L)
            return
        }

        val nextIdx = if (LocalPlaybackStateHolder.shuffleEnabled && queue.size > 1) {
            var candidate = curIdx
            repeat(5) {
                candidate = Random.nextInt(queue.size)
                if (candidate != curIdx) return@repeat
            }
            candidate
        } else {
            val raw = curIdx + delta
            when {
                raw in queue.indices -> raw
                wrapAround && raw >= queue.size -> 0
                wrapAround && raw < 0 -> queue.lastIndex
                else -> curIdx
            }
        }

        playLocalTrackAtIndex(nextIdx)
    }

    private fun resumeLocalInternal() {
        val mp = localPlayer
        if (mp == null || !localPrepared) {
            val idx = LocalPlaybackStateHolder.currentIndex
            if (idx in LocalPlaybackStateHolder.queue.indices) {
                playLocalTrackAtIndex(idx)
            }
            return
        }
        if (!requestLocalAudioFocus()) return
        try {
            mp.start()
            isPlaying = true
            acquireWakeLock()
            syncLocalHolder()
            updatePlaybackState()
            publishNotification()
            syncHomeWidget()
            broadcastLocalState()
            mainHandler.removeCallbacks(localProgressRunnable)
            mainHandler.postDelayed(localProgressRunnable, 350L)
        } catch (_: Exception) {
        }
    }

    private fun pauseLocalInternal() {
        mainHandler.removeCallbacks(localProgressRunnable)
        try {
            if (localPrepared && localPlayer?.isPlaying == true) {
                localPlayer?.pause()
                positionMs = localPlayer?.currentPosition?.toLong()?.coerceAtLeast(0L) ?: positionMs
            }
        } catch (_: Exception) {
        }
        isPlaying = false
        releaseWakeLock()
        syncLocalHolder()
        updatePlaybackState()
        publishNotification()
        syncHomeWidget()
        broadcastLocalState()
    }

    private fun seekLocalInternal(posMs: Long) {
        val mp = localPlayer ?: return
        if (!localPrepared) return
        val clamped = posMs.coerceIn(0L, durationMs.coerceAtLeast(0L))
        try {
            mp.seekTo(clamped.toInt())
            positionMs = clamped
            syncLocalHolder()
            updatePlaybackState()
            syncHomeWidget()
            broadcastLocalState()
        } catch (_: Exception) {
        }
    }

    private fun releaseLocalPlayer() {
        mainHandler.removeCallbacks(localProgressRunnable)
        localPrepared = false
        try {
            localPlayer?.reset()
            localPlayer?.release()
        } catch (_: Exception) {
        }
        localPlayer = null
        abandonLocalAudioFocus()
        releaseWakeLock()
    }

    private fun requestLocalAudioFocus(): Boolean {
        if (hasLocalAudioFocus) return true
        return try {
            val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build()
                    )
                    .setOnAudioFocusChangeListener(focusChangeListener, mainHandler)
                    .build()
                audioFocusRequest = req
                audioManager.requestAudioFocus(req)
            } else {
                @Suppress("DEPRECATION")
                audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                )
            }
            hasLocalAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            hasLocalAudioFocus
        } catch (_: Exception) {
            true
        }
    }

    private fun abandonLocalAudioFocus() {
        if (!hasLocalAudioFocus) return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
                audioFocusRequest = null
            } else {
                @Suppress("DEPRECATION")
                audioManager.abandonAudioFocus(focusChangeListener)
            }
        } catch (_: Exception) {
        }
        hasLocalAudioFocus = false
    }

    private fun loadLocalArtworkAsync(track: LocalTrack) {
        imageExecutor.execute {
            val rawBmp = LocalAudioRepository.loadAlbumArt(this, track, 640) ?: return@execute
            if (sourceMode != SOURCE_LOCAL || currentVideoId != track.id) return@execute

            val accent = VinylArtworkRenderer.extractAccentColor(rawBmp)
            val lockscreenCover = VinylArtworkRenderer.renderLockscreenCoverArt(rawBmp, 720)
            val widgetVinyl = VinylArtworkRenderer.renderTransparentVinylDisc(rawBmp, 320)

            mainHandler.post {
                if (sourceMode != SOURCE_LOCAL || currentVideoId != track.id) return@post
                currentAccentColor = accent
                currentBitmap = lockscreenCover
                currentWidgetDiscBitmap = widgetVinyl
                LocalPlaybackStateHolder.accentColor = accent
                updateMetadata()
                publishNotification()
                syncHomeWidget()
                broadcastLocalState()
            }
        }
    }

    private fun syncLocalHolder() {
        if (sourceMode != SOURCE_LOCAL) return
        LocalPlaybackStateHolder.isLocalMode = true
        LocalPlaybackStateHolder.isPlaying = isPlaying
        LocalPlaybackStateHolder.positionMs = positionMs
        LocalPlaybackStateHolder.durationMs = durationMs
        LocalPlaybackStateHolder.accentColor = currentAccentColor
    }

    private fun broadcastLocalState() {
        val track = LocalPlaybackStateHolder.currentTrack
        val intent = Intent(BROADCAST_LOCAL_STATE).apply {
            setPackage(packageName)
            putExtra(EXTRA_LOCAL_TRACK_ID, track?.id ?: "")
            putExtra(EXTRA_LOCAL_INDEX, LocalPlaybackStateHolder.currentIndex)
            putExtra(EXTRA_TITLE, track?.title ?: currentTitle)
            putExtra(EXTRA_ARTIST, track?.artist ?: currentArtist)
            putExtra(EXTRA_LOCAL_ALBUM, track?.album ?: currentAlbum)
            putExtra(EXTRA_IS_PLAYING, LocalPlaybackStateHolder.isLocalMode && isPlaying)
            putExtra(EXTRA_DURATION_MS, durationMs)
            putExtra(EXTRA_POSITION_MS, positionMs)
            putExtra(EXTRA_LOCAL_SHUFFLE, LocalPlaybackStateHolder.shuffleEnabled)
            putExtra(EXTRA_LOCAL_REPEAT, LocalPlaybackStateHolder.repeatMode)
            putExtra(EXTRA_LOCAL_ACCENT, currentAccentColor)
        }
        sendBroadcast(intent)
    }

    // endregion

    private fun acquireWakeLock() {
        try {
            if (wakeLock?.isHeld == false) {
                wakeLock?.acquire(6 * 60 * 60 * 1000L)
            }
        } catch (_: Exception) {
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }
    }

    private fun updatePlaybackState() {
        val state = if (isPlaying) {
            PlaybackStateCompat.STATE_PLAYING
        } else {
            PlaybackStateCompat.STATE_PAUSED
        }
        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
            PlaybackStateCompat.ACTION_SEEK_TO or
            PlaybackStateCompat.ACTION_STOP

        mediaSession.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(state, positionMs, if (isPlaying) 1.0f else 0.0f)
                .build()
        )
    }

    private fun updateMetadata() {
        val builder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_MEDIA_ID, currentVideoId.ifBlank { currentTitle })
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)

        currentBitmap?.let {
            builder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it)
            builder.putBitmap(MediaMetadataCompat.METADATA_KEY_ART, it)
            builder.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, it)
        }
        mediaSession.setMetadata(builder.build())
    }

    private fun syncHomeWidget() {
        MusicWidgetProvider.updateAllWidgets(
            context = this,
            title = currentTitle,
            artist = if (sourceMode == SOURCE_LOCAL) "$currentArtist · Local" else currentArtist,
            isPlaying = isPlaying,
            hasTrack = hasTrack,
            accentColor = currentAccentColor,
            durationMs = durationMs,
            positionMs = positionMs,
            vinylDiscBitmap = currentWidgetDiscBitmap
        )
    }

    private fun fetchArtworkAsync(expectedVideoId: String, primaryArtworkUrl: String) {
        imageExecutor.execute {
            val candidates = buildList {
                if (expectedVideoId.isNotBlank()) {
                    add("https://i.ytimg.com/vi/$expectedVideoId/maxresdefault.jpg")
                    add("https://i.ytimg.com/vi/$expectedVideoId/sddefault.jpg")
                    add("https://i.ytimg.com/vi/$expectedVideoId/hqdefault.jpg")
                }
                if (primaryArtworkUrl.isNotBlank()) {
                    add(primaryArtworkUrl)
                }
                if (expectedVideoId.isNotBlank()) {
                    add("https://i.ytimg.com/vi/$expectedVideoId/mqdefault.jpg")
                }
            }

            var loadedBmp: Bitmap? = null
            for (candidateUrl in candidates) {
                try {
                    val conn = (URL(candidateUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 5000
                        readTimeout = 5000
                        instanceFollowRedirects = true
                        setRequestProperty("User-Agent", "Mozilla/5.0")
                        doInput = true
                    }
                    conn.connect()
                    if (conn.responseCode == HttpURLConnection.HTTP_OK) {
                        val decoded = BitmapFactory.decodeStream(conn.inputStream)
                        if (decoded != null && decoded.width >= 240 && decoded.height >= 160) {
                            loadedBmp = decoded
                            conn.disconnect()
                            break
                        } else if (decoded != null && !decoded.isRecycled) {
                            decoded.recycle()
                        }
                    }
                    conn.disconnect()
                } catch (_: Exception) {
                }
            }

            val rawBmp = loadedBmp ?: return@execute
            if (sourceMode != SOURCE_WEB ||
                (expectedVideoId != currentVideoId && primaryArtworkUrl != currentArtworkUrl)
            ) {
                if (!rawBmp.isRecycled) rawBmp.recycle()
                return@execute
            }

            val accent = VinylArtworkRenderer.extractAccentColor(rawBmp)
            val lockscreenCover = VinylArtworkRenderer.renderLockscreenCoverArt(rawBmp, 720)
            val widgetVinyl = VinylArtworkRenderer.renderTransparentVinylDisc(rawBmp, 320)
            if (!rawBmp.isRecycled) rawBmp.recycle()

            mainHandler.post {
                if (sourceMode != SOURCE_WEB ||
                    (expectedVideoId != currentVideoId && primaryArtworkUrl != currentArtworkUrl)
                ) {
                    return@post
                }
                currentAccentColor = accent
                currentBitmap = lockscreenCover
                currentWidgetDiscBitmap = widgetVinyl
                updateMetadata()
                publishNotification()
                syncHomeWidget()
            }
        }
    }

    private fun buildNotification(): Notification {
        val targetActivity = if (sourceMode == SOURCE_LOCAL) {
            LocalPlayerActivity::class.java
        } else {
            MainActivity::class.java
        }
        val launchIntent = Intent(this, targetActivity).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            this,
            if (sourceMode == SOURCE_LOCAL) 10 else 0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val prevIntent = serviceActionIntent(ACTION_PREVIOUS, 1)
        val toggleIntent = serviceActionIntent(if (isPlaying) ACTION_PAUSE else ACTION_PLAY, 2)
        val nextIntent = serviceActionIntent(ACTION_NEXT, 3)

        val toggleIcon = if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
        val toggleLabel = if (isPlaying) "Pause" else "Play"

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText(if (sourceMode == SOURCE_LOCAL) "7K Local" else "7K Music")
            .setSmallIcon(R.drawable.ic_music_note)
            .setLargeIcon(currentBitmap)
            .setColor(currentAccentColor)
            .setColorized(true)
            .setContentIntent(contentIntent)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Previous", prevIntent)
            .addAction(toggleIcon, toggleLabel, toggleIntent)
            .addAction(android.R.drawable.ic_media_next, "Next", nextIntent)
            .setStyle(
                MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()
    }

    private fun publishNotification() {
        val notification = buildNotification()
        if (!isForegroundActive) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            isForegroundActive = true
        } else {
            notificationManager.notify(NOTIFICATION_ID, notification)
        }
    }

    private fun serviceActionIntent(action: String, reqCode: Int): PendingIntent {
        val intent = Intent(this, MediaPlaybackService::class.java).setAction(action)
        return PendingIntent.getService(
            this,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun dispatchWebCommand(command: String, value: Double) {
        val intent = Intent(BROADCAST_WEB_COMMAND).apply {
            setPackage(packageName)
            putExtra(EXTRA_COMMAND, command)
            putExtra(EXTRA_VALUE, value)
        }
        sendBroadcast(intent)
    }

    private fun stopForegroundPlayback() {
        releaseWakeLock()
        isPlaying = false
        hasTrack = false
        isForegroundActive = false
        LocalPlaybackStateHolder.isPlaying = false
        LocalPlaybackStateHolder.isLocalMode = false
        MusicWidgetProvider.updateAllWidgets(
            context = this,
            title = "Tap to Spin a Track",
            artist = "Background Audio Ready",
            isPlaying = false,
            hasTrack = false,
            accentColor = Color.parseColor("#1D4ED8"),
            durationMs = 0L,
            positionMs = 0L,
            vinylDiscBitmap = VinylArtworkRenderer.renderDefaultLogoDisc(this)
        )
        broadcastLocalState()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.notification_channel_desc)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(false)
            }
            notificationManager.createNotificationChannel(channel)
        }
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(noisyReceiver)
        } catch (_: Exception) {
        }
        releaseLocalPlayer()
        mainHandler.removeCallbacksAndMessages(null)
        isPlaying = false
        hasTrack = false
        isForegroundActive = false
        syncHomeWidget()
        releaseWakeLock()
        mediaSession.isActive = false
        mediaSession.release()
        imageExecutor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
