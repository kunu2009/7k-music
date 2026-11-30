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
import android.os.Build
import android.os.IBinder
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

class MediaPlaybackService : Service(), AudioManager.OnAudioFocusChangeListener {

    companion object {
        const val CHANNEL_ID = "7k_music_playback"
        const val NOTIFICATION_ID = 7001

        const val ACTION_SYNC_STATE = "com.music7k.app.ACTION_SYNC_STATE"
        const val ACTION_PLAY = "com.music7k.app.ACTION_PLAY"
        const val ACTION_PAUSE = "com.music7k.app.ACTION_PAUSE"
        const val ACTION_TOGGLE = "com.music7k.app.ACTION_TOGGLE"
        const val ACTION_NEXT = "com.music7k.app.ACTION_NEXT"
        const val ACTION_PREVIOUS = "com.music7k.app.ACTION_PREVIOUS"
        const val ACTION_STOP = "com.music7k.app.ACTION_STOP"

        const val BROADCAST_WEB_COMMAND = "com.music7k.app.BROADCAST_WEB_COMMAND"
        const val EXTRA_COMMAND = "command"
        const val EXTRA_VALUE = "value"

        const val EXTRA_TITLE = "title"
        const val EXTRA_ARTIST = "artist"
        const val EXTRA_ARTWORK_URL = "artworkUrl"
        const val EXTRA_IS_PLAYING = "isPlaying"
        const val EXTRA_DURATION_MS = "durationMs"
        const val EXTRA_POSITION_MS = "positionMs"
    }

    private lateinit var audioManager: AudioManager
    private lateinit var mediaSession: MediaSessionCompat
    private var wakeLock: PowerManager.WakeLock? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var hasAudioFocus = false
    private var pausedByFocusLoss = false

    private var currentTitle = "7K Music"
    private var currentArtist = "Streaming"
    private var currentArtworkUrl = ""
    private var currentBitmap: Bitmap? = null
    private var currentWidgetDiscBitmap: Bitmap? = null
    private var currentAccentColor: Int = Color.parseColor("#1D4ED8")
    private var isPlaying = false
    private var hasTrack = false
    private var durationMs = 0L
    private var positionMs = 0L

    private val imageExecutor = Executors.newSingleThreadExecutor()

    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && isPlaying) {
                dispatchWebCommand("pause", 0.0)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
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
                    dispatchWebCommand("play", 0.0)
                }

                override fun onPause() {
                    dispatchWebCommand("pause", 0.0)
                }

                override fun onSkipToNext() {
                    dispatchWebCommand("next", 0.0)
                }

                override fun onSkipToPrevious() {
                    dispatchWebCommand("previous", 0.0)
                }

                override fun onSeekTo(pos: Long) {
                    dispatchWebCommand("seekto", pos / 1000.0)
                }

                override fun onStop() {
                    dispatchWebCommand("pause", 0.0)
                    stopForegroundPlayback()
                }
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SYNC_STATE -> {
                val title = intent.getStringExtra(EXTRA_TITLE) ?: currentTitle
                val artist = intent.getStringExtra(EXTRA_ARTIST) ?: currentArtist
                val artworkUrl = intent.getStringExtra(EXTRA_ARTWORK_URL) ?: ""
                val nextPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false)
                durationMs = intent.getLongExtra(EXTRA_DURATION_MS, durationMs).coerceAtLeast(0L)
                positionMs = intent.getLongExtra(EXTRA_POSITION_MS, positionMs).coerceAtLeast(0L)

                currentTitle = title
                currentArtist = artist
                isPlaying = nextPlaying
                hasTrack = true

                if (isPlaying) {
                    requestAudioFocus()
                    acquireWakeLock()
                } else {
                    releaseWakeLock()
                }

                updatePlaybackState()
                updateMetadata()
                promoteForegroundNotification()
                syncHomeWidget()

                if (artworkUrl.isNotBlank() && artworkUrl != currentArtworkUrl) {
                    currentArtworkUrl = artworkUrl
                    fetchArtworkAsync(artworkUrl)
                }
            }

            ACTION_PLAY -> {
                promoteForegroundNotification()
                dispatchWebCommand("play", 0.0)
            }
            ACTION_PAUSE -> {
                promoteForegroundNotification()
                dispatchWebCommand("pause", 0.0)
            }
            ACTION_TOGGLE -> {
                promoteForegroundNotification()
                dispatchWebCommand("toggle", 0.0)
            }
            ACTION_NEXT -> {
                promoteForegroundNotification()
                dispatchWebCommand("next", 0.0)
            }
            ACTION_PREVIOUS -> {
                promoteForegroundNotification()
                dispatchWebCommand("previous", 0.0)
            }
            ACTION_STOP -> {
                dispatchWebCommand("pause", 0.0)
                stopForegroundPlayback()
            }
        }
        return START_STICKY
    }

    private fun requestAudioFocus() {
        if (hasAudioFocus) return
        val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener(this)
                .build()
            audioFocusRequest = req
            audioManager.requestAudioFocus(req)
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                this,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            )
        }
        hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonAudioFocus() {
        if (!hasAudioFocus) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        } else {
            @Suppress("DEPRECATION")
            audioManager.abandonAudioFocus(this)
        }
        hasAudioFocus = false
    }

    override fun onAudioFocusChange(focusChange: Int) {
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS -> {
                hasAudioFocus = false
                pausedByFocusLoss = false
                if (isPlaying) dispatchWebCommand("pause", 0.0)
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                if (isPlaying) {
                    pausedByFocusLoss = true
                    dispatchWebCommand("pause", 0.0)
                }
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                hasAudioFocus = true
                if (pausedByFocusLoss) {
                    pausedByFocusLoss = false
                    dispatchWebCommand("play", 0.0)
                }
            }
        }
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock?.isHeld == false) {
                wakeLock?.acquire(4 * 60 * 60 * 1000L)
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
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, "7K Music")
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs)

        currentBitmap?.let {
            builder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it)
            builder.putBitmap(MediaMetadataCompat.METADATA_KEY_ART, it)
        }
        mediaSession.setMetadata(builder.build())
    }

    private fun syncHomeWidget() {
        MusicWidgetProvider.updateAllWidgets(
            context = this,
            title = currentTitle,
            artist = currentArtist,
            isPlaying = isPlaying,
            hasTrack = hasTrack,
            accentColor = currentAccentColor,
            durationMs = durationMs,
            positionMs = positionMs,
            vinylDiscBitmap = currentWidgetDiscBitmap
        )
    }

    private fun fetchArtworkAsync(artworkUrl: String) {
        imageExecutor.execute {
            try {
                val url = URL(artworkUrl)
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 5000
                    readTimeout = 5000
                    doInput = true
                }
                conn.connect()
                if (conn.responseCode == HttpURLConnection.HTTP_OK) {
                    val rawBmp = BitmapFactory.decodeStream(conn.inputStream)
                    if (rawBmp != null && artworkUrl == currentArtworkUrl) {
                        val accent = VinylArtworkRenderer.extractAccentColor(rawBmp)
                        val lockscreenVinyl = VinylArtworkRenderer.renderLockscreenVinyl(rawBmp, accent)
                        val widgetVinyl = VinylArtworkRenderer.renderTransparentVinylDisc(rawBmp, 320)
                        if (!rawBmp.isRecycled) rawBmp.recycle()

                        currentAccentColor = accent
                        currentBitmap = lockscreenVinyl
                        currentWidgetDiscBitmap = widgetVinyl
                        updateMetadata()
                        promoteForegroundNotification()
                        syncHomeWidget()
                    }
                }
                conn.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun buildNotification(): Notification {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            this,
            0,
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
            .setSubText("7K Music · Vinyl Lockscreen")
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

    private fun promoteForegroundNotification() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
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
        abandonAudioFocus()
        isPlaying = false
        hasTrack = false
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
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(noisyReceiver)
        } catch (_: Exception) {
        }
        isPlaying = false
        hasTrack = false
        syncHomeWidget()
        releaseWakeLock()
        abandonAudioFocus()
        mediaSession.isActive = false
        mediaSession.release()
        imageExecutor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
