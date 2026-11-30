package com.music7k.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews

class CircleVinylWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val snap = MusicWidgetProvider.loadSnapshot(context)
        for (widgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(widgetId, buildCircleViews(context, snap))
        }
    }

    companion object {
        fun buildCircleViews(context: Context, snap: WidgetSnapshot): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_vinyl_circle)

            views.setImageViewBitmap(R.id.circle_widget_disc, snap.vinylDisc)
            views.setViewVisibility(
                R.id.circle_widget_spin_ring,
                if (snap.isPlaying) View.VISIBLE else View.GONE
            )
            views.setImageViewResource(
                R.id.circle_widget_tonearm,
                if (snap.isPlaying) R.drawable.ic_tonearm_playing else R.drawable.ic_tonearm_paused
            )
            views.setImageViewResource(
                R.id.circle_widget_play_btn,
                if (snap.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            )
            views.setTextViewText(
                R.id.circle_widget_title,
                if (snap.hasTrack) snap.title else "7K Vinyl"
            )

            val openAppPending = MusicWidgetProvider.openAppIntent(context, 200)
            views.setOnClickPendingIntent(R.id.circle_widget_root, openAppPending)
            views.setOnClickPendingIntent(R.id.circle_widget_disc, openAppPending)

            views.setOnClickPendingIntent(
                R.id.circle_widget_play_btn,
                MusicWidgetProvider.widgetControlIntent(
                    context,
                    if (snap.isPlaying) MediaPlaybackService.ACTION_PAUSE else MediaPlaybackService.ACTION_PLAY,
                    201,
                    snap.hasTrack
                )
            )

            return views
        }
    }
}
