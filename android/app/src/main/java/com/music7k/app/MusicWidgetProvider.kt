package com.music7k.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import java.io.File
import java.io.FileOutputStream

data class WidgetSnapshot(
    val title: String,
    val artist: String,
    val isPlaying: Boolean,
    val hasTrack: Boolean,
    val accentColor: Int,
    val durationMs: Long,
    val positionMs: Long,
    val vinylDisc: Bitmap
)

class MusicWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val snap = loadSnapshot(context)
        for (widgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(widgetId, buildCardViews(context, snap))
        }
    }

    companion object {
        private const val PREFS_NAME = "7k_widget_state"
        private const val KEY_TITLE = "title"
        private const val KEY_ARTIST = "artist"
        private const val KEY_PLAYING = "isPlaying"
        private const val KEY_HAS_TRACK = "hasTrack"
        private const val KEY_ACCENT = "accentColor"
        private const val KEY_DURATION = "durationMs"
        private const val KEY_POSITION = "positionMs"
        private const val CACHE_DISC_FILE = "widget_vinyl_disc.png"

        fun loadSnapshot(context: Context): WidgetSnapshot {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return WidgetSnapshot(
                title = prefs.getString(KEY_TITLE, "Tap to Spin a Track") ?: "Tap to Spin a Track",
                artist = prefs.getString(KEY_ARTIST, "Background Audio Ready") ?: "Background Audio Ready",
                isPlaying = prefs.getBoolean(KEY_PLAYING, false),
                hasTrack = prefs.getBoolean(KEY_HAS_TRACK, false),
                accentColor = prefs.getInt(KEY_ACCENT, Color.parseColor("#1D4ED8")),
                durationMs = prefs.getLong(KEY_DURATION, 0L),
                positionMs = prefs.getLong(KEY_POSITION, 0L),
                vinylDisc = loadCachedDisc(context) ?: VinylArtworkRenderer.renderDefaultLogoDisc(context)
            )
        }

        fun updateAllWidgets(
            context: Context,
            title: String,
            artist: String,
            isPlaying: Boolean,
            hasTrack: Boolean,
            accentColor: Int,
            durationMs: Long,
            positionMs: Long,
            vinylDiscBitmap: Bitmap?
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_TITLE, title)
                .putString(KEY_ARTIST, artist)
                .putBoolean(KEY_PLAYING, isPlaying)
                .putBoolean(KEY_HAS_TRACK, hasTrack)
                .putInt(KEY_ACCENT, accentColor)
                .putLong(KEY_DURATION, durationMs)
                .putLong(KEY_POSITION, positionMs)
                .apply()

            if (vinylDiscBitmap != null) {
                saveCachedDisc(context, vinylDiscBitmap)
            }

            val resolvedDisc = vinylDiscBitmap
                ?: loadCachedDisc(context)
                ?: VinylArtworkRenderer.renderDefaultLogoDisc(context)

            val snap = WidgetSnapshot(
                title = title,
                artist = artist,
                isPlaying = isPlaying,
                hasTrack = hasTrack,
                accentColor = accentColor,
                durationMs = durationMs,
                positionMs = positionMs,
                vinylDisc = resolvedDisc
            )

            val manager = AppWidgetManager.getInstance(context)

            val cardIds = manager.getAppWidgetIds(ComponentName(context, MusicWidgetProvider::class.java))
            if (cardIds.isNotEmpty()) {
                val cardViews = buildCardViews(context, snap)
                for (id in cardIds) manager.updateAppWidget(id, cardViews)
            }

            val circleIds = manager.getAppWidgetIds(ComponentName(context, CircleVinylWidgetProvider::class.java))
            if (circleIds.isNotEmpty()) {
                val circleViews = CircleVinylWidgetProvider.buildCircleViews(context, snap)
                for (id in circleIds) manager.updateAppWidget(id, circleViews)
            }

            val miniIds = manager.getAppWidgetIds(ComponentName(context, MiniBarWidgetProvider::class.java))
            if (miniIds.isNotEmpty()) {
                val miniViews = MiniBarWidgetProvider.buildMiniBarViews(context, snap)
                for (id in miniIds) manager.updateAppWidget(id, miniViews)
            }
        }

        fun buildCardViews(context: Context, snap: WidgetSnapshot): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_vinyl_player)

            val backdrop = VinylArtworkRenderer.renderWidgetBackdrop(snap.accentColor)
            views.setImageViewBitmap(R.id.widget_bg_tint, backdrop)
            views.setImageViewBitmap(R.id.widget_vinyl_disc, snap.vinylDisc)

            views.setTextViewText(
                R.id.widget_status_label,
                when {
                    snap.isPlaying -> "7K MUSIC · SPINNING"
                    snap.hasTrack -> "7K MUSIC · PAUSED"
                    else -> "7K MUSIC · VINYL"
                }
            )
            views.setTextViewText(R.id.widget_track_title, snap.title)
            views.setTextViewText(R.id.widget_track_artist, snap.artist)

            views.setViewVisibility(
                R.id.widget_vinyl_spin_ring,
                if (snap.isPlaying) View.VISIBLE else View.GONE
            )
            views.setImageViewResource(
                R.id.widget_tonearm,
                if (snap.isPlaying) R.drawable.ic_tonearm_playing else R.drawable.ic_tonearm_paused
            )
            views.setImageViewResource(
                R.id.widget_btn_play_pause,
                if (snap.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            )

            val progressPermille = if (snap.durationMs > 0L) {
                ((snap.positionMs.toDouble() / snap.durationMs.toDouble()) * 1000.0).toInt().coerceIn(0, 1000)
            } else {
                0
            }
            views.setProgressBar(R.id.widget_progress, 1000, progressPermille, false)

            val openAppPending = openAppIntent(context, 100)
            views.setOnClickPendingIntent(R.id.widget_root, openAppPending)
            views.setOnClickPendingIntent(R.id.widget_turntable_container, openAppPending)

            views.setOnClickPendingIntent(
                R.id.widget_btn_prev,
                widgetControlIntent(context, MediaPlaybackService.ACTION_PREVIOUS, 101, snap.hasTrack)
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_play_pause,
                widgetControlIntent(
                    context,
                    if (snap.isPlaying) MediaPlaybackService.ACTION_PAUSE else MediaPlaybackService.ACTION_PLAY,
                    102,
                    snap.hasTrack
                )
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_next,
                widgetControlIntent(context, MediaPlaybackService.ACTION_NEXT, 103, snap.hasTrack)
            )

            return views
        }

        fun openAppIntent(context: Context, requestCode: Int): PendingIntent {
            val openApp = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            return PendingIntent.getActivity(
                context,
                requestCode,
                openApp,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun widgetControlIntent(
            context: Context,
            action: String,
            requestCode: Int,
            hasTrack: Boolean
        ): PendingIntent {
            if (!hasTrack) {
                return openAppIntent(context, requestCode)
            }

            val serviceIntent = Intent(context, MediaPlaybackService::class.java).setAction(action)
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PendingIntent.getForegroundService(
                    context,
                    requestCode,
                    serviceIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            } else {
                PendingIntent.getService(
                    context,
                    requestCode,
                    serviceIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }
        }

        private fun saveCachedDisc(context: Context, bitmap: Bitmap) {
            try {
                val outFile = File(context.cacheDir, CACHE_DISC_FILE)
                FileOutputStream(outFile).use { stream ->
                    bitmap.compress(Bitmap.CompressFormat.PNG, 92, stream)
                }
            } catch (_: Exception) {
            }
        }

        private fun loadCachedDisc(context: Context): Bitmap? {
            return try {
                val file = File(context.cacheDir, CACHE_DISC_FILE)
                if (file.exists()) BitmapFactory.decodeFile(file.absolutePath) else null
            } catch (_: Exception) {
                null
            }
        }
    }
}
