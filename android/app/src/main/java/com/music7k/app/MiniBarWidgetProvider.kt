package com.music7k.app

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews

class MiniBarWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val snap = MusicWidgetProvider.loadSnapshot(context)
        for (widgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(widgetId, buildMiniBarViews(context, snap))
        }
    }

    companion object {
        fun buildMiniBarViews(context: Context, snap: WidgetSnapshot): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_vinyl_minibar)

            val backdrop = VinylArtworkRenderer.renderMiniBarBackdrop(snap.accentColor)
            views.setImageViewBitmap(R.id.mini_widget_bg_tint, backdrop)
            views.setImageViewBitmap(R.id.mini_widget_disc, snap.vinylDisc)

            views.setViewVisibility(
                R.id.mini_widget_spin_ring,
                if (snap.isPlaying) View.VISIBLE else View.GONE
            )
            views.setTextViewText(R.id.mini_widget_title, snap.title)
            views.setTextViewText(R.id.mini_widget_artist, snap.artist)
            views.setImageViewResource(
                R.id.mini_widget_btn_play_pause,
                if (snap.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play
            )

            val openAppPending = MusicWidgetProvider.openAppIntent(context, 300)
            views.setOnClickPendingIntent(R.id.mini_widget_root, openAppPending)
            views.setOnClickPendingIntent(R.id.mini_widget_disc_wrap, openAppPending)

            views.setOnClickPendingIntent(
                R.id.mini_widget_btn_prev,
                MusicWidgetProvider.widgetControlIntent(
                    context,
                    MediaPlaybackService.ACTION_PREVIOUS,
                    301,
                    snap.hasTrack
                )
            )
            views.setOnClickPendingIntent(
                R.id.mini_widget_btn_play_pause,
                MusicWidgetProvider.widgetControlIntent(
                    context,
                    if (snap.isPlaying) MediaPlaybackService.ACTION_PAUSE else MediaPlaybackService.ACTION_PLAY,
                    302,
                    snap.hasTrack
                )
            )
            views.setOnClickPendingIntent(
                R.id.mini_widget_btn_next,
                MusicWidgetProvider.widgetControlIntent(
                    context,
                    MediaPlaybackService.ACTION_NEXT,
                    303,
                    snap.hasTrack
                )
            )

            return views
        }
    }
}
