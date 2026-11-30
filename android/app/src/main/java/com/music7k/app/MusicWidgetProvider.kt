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

class MusicWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val title = prefs.getString(KEY_TITLE, "Tap to Spin a Track") ?: "Tap to Spin a Track"
        val artist = prefs.getString(KEY_ARTIST, "Background Audio Ready") ?: "Background Audio Ready"
        val isPlaying = prefs.getBoolean(KEY_PLAYING, false)
        val hasTrack = prefs.getBoolean(KEY_HAS_TRACK, false)
        val accentColor = prefs.getInt(KEY_ACCENT, Color.parseColor("#1D4ED8"))
        val durationMs = prefs.getLong(KEY_DURATION, 0L)
        val positionMs = prefs.getLong(KEY_POSITION, 0L)
        val vinylDisc = loadCachedDisc(context) ?: VinylArtworkRenderer.renderDefaultLogoDisc(context)

        for (widgetId in appWidgetIds) {
            val views = buildRemoteViews(
                context = context,
                title = title,
                artist = artist,
                isPlaying = isPlaying,
                hasTrack = hasTrack,
                accentColor = accentColor,
                durationMs = durationMs,
                positionMs = positionMs,
                vinylDisc = vinylDisc
            )
            appWidgetManager.updateAppWidget(widgetId, views)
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

            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, MusicWidgetProvider::class.java)
            val ids = manager.getAppWidgetIds(component)
            if (ids.isEmpty()) return

            val resolvedDisc = vinylDiscBitmap
                ?: loadCachedDisc(context)
                ?: VinylArtworkRenderer.renderDefaultLogoDisc(context)

            for (widgetId in ids) {
                val views = buildRemoteViews(
                    context = context,
                    title = title,
                    artist = artist,
                    isPlaying = isPlaying,
                    hasTrack = hasTrack,
                    accentColor = accentColor,
                    durationMs = durationMs,
                    positionMs = positionMs,
                    vinylDisc = resolvedDisc
                )
                manager.updateAppWidget(widgetId, views)
            }
        }

        private fun buildRemoteViews(
            context: Context,
            title: String,
            artist: String,
            isPlaying: Boolean,
            hasTrack: Boolean,
            accentColor: Int,
            durationMs: Long,
            positionMs: Long,
            vinylDisc: Bitmap
        ): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_vinyl_player)

            val backdrop = VinylArtworkRenderer.renderWidgetBackdrop(accentColor)
            views.setImageViewBitmap(R.id.widget_bg_tint, backdrop)
            views.setImageViewBitmap(R.id.widget_vinyl_disc, vinylDisc)

            views.setTextViewText(
                R.id.widget_status_label,
                when {
                    isPlaying -> "7K MUSIC · SPINNING"
                    hasTrack -> "7K MUSIC · PAUSED"
                    else -> "7K MUSIC · VINYL"
                }
            )
            views.setTextViewText(R.id.widget_track_title, title)
            views.setTextViewText(R.id.widget_track_artist, artist)

            views.setViewVisibility(
                R.id.widget_vinyl_spin_ring,
                if (isPlaying) View.VISIBLE else View.GONE
            )
            views.setImageViewResource(
                R.id.widget_tonearm,
                if (isPlaying) R.drawable.ic_tonearm_playing else R.drawable.ic_tonearm_paused
            )
            views.setImageViewResource(
                R.id.widget_btn_play_pause,
                if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            )

            val progressPermille = if (durationMs > 0L) {
                ((positionMs.toDouble() / durationMs.toDouble()) * 1000.0).toInt().coerceIn(0, 1000)
            } else {
                0
            }
            views.setProgressBar(R.id.widget_progress, 1000, progressPermille, false)

            val openAppIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openAppPending = PendingIntent.getActivity(
                context,
                100,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, openAppPending)
            views.setOnClickPendingIntent(R.id.widget_turntable_container, openAppPending)

            views.setOnClickPendingIntent(
                R.id.widget_btn_prev,
                widgetControlIntent(context, MediaPlaybackService.ACTION_PREVIOUS, 101, hasTrack)
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_play_pause,
                widgetControlIntent(
                    context,
                    if (isPlaying) MediaPlaybackService.ACTION_PAUSE else MediaPlaybackService.ACTION_PLAY,
                    102,
                    hasTrack
                )
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_next,
                widgetControlIntent(context, MediaPlaybackService.ACTION_NEXT, 103, hasTrack)
            )

            return views
        }

        private fun widgetControlIntent(
            context: Context,
            action: String,
            requestCode: Int,
            hasTrack: Boolean
        ): PendingIntent {
            if (!hasTrack) {
                val launchIntent = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                return PendingIntent.getActivity(
                    context,
                    requestCode,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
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
