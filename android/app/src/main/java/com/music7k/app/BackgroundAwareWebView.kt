package com.music7k.app

import android.content.Context
import android.util.AttributeSet
import android.view.View
import android.webkit.WebView

/**
 * Custom WebView that keeps Chromium's media pipeline active when the screen locks
 * or the app enters the background while music is playing.
 */
class BackgroundAwareWebView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : WebView(context, attrs, defStyleAttr) {

    @Volatile
    var keepActiveInBackground: Boolean = false

    override fun onWindowVisibilityChanged(visibility: Int) {
        if (keepActiveInBackground && visibility != View.VISIBLE) {
            // Prevent Chromium WebView from suspending HTML5/YouTube media playback on screen lock
            super.onWindowVisibilityChanged(View.VISIBLE)
        } else {
            super.onWindowVisibilityChanged(visibility)
        }
    }
}
