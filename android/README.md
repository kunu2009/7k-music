# 7K Music Native Android Wrapper

Lightweight Kotlin Android shell pointing to `https://7kmusic.vercel.app`, built to deliver reliable **background audio focus**, **lockscreen vinyl disc playback**, and **screen-off continuity** for 7K Music.

## Native Capabilities
- **3 Home Screen Vinyl Widgets**:
  1. **7K Vinyl Card (4×2)** (`MusicWidgetProvider`): Full cover-tinted glass card with grooved spinning vinyl disc, gold tonearm, track info, progress bar, and Prev / Play-Pause / Next controls.
  2. **7K Circle Vinyl (2×2)** (`CircleVinylWidgetProvider`): Pure floating circular vinyl record with spinning sheen ring, tonearm, and center spindle play/pause button (no rectangular box).
  3. **7K Mini Bar (4×1)** (`MiniBarWidgetProvider`): Compact pill dock with spinning vinyl disc, track title, and transport controls.
- **Lockscreen Vinyl Disc & Dynamic Colorization**: `MediaPlaybackService` renders a 512×512 grooved vinyl record around each track cover, extracts its dominant color accent, and applies dynamic notification colorization on the Android lockscreen player.
- **Midnight Cobalt Native Chrome & Splash**: Dark system bars (`#050915`) and a spinning 7K vinyl startup overlay prevent any white flash while launching.
- **`MediaPlaybackService` (Foreground Service)**: Acquires `AudioFocusRequest` (`AUDIOFOCUS_GAIN`) and `PARTIAL_WAKE_LOCK` while streaming.
- **`MediaSessionCompat` Hardware Controls**: Syncs track metadata, progress, Play, Pause, Next, Previous, and Seek to Android lock screen, notification shade, and Bluetooth devices.
- **`BackgroundAwareWebView`**: Keeps Chromium's visibility state active during active music playback so screen-off doesn't freeze playback timers.
- **Audio Becoming Noisy**: Automatically pauses playback when wired/Bluetooth headphones disconnect.

## Automated APK Build via GitHub Actions (No Android Studio Required)
Run once from the project root:
```bash
bash scripts/push-and-build-apk.sh https://github.com/<your-username>/<your-repo>.git
```
The included `.github/workflows/build-android-apk.yml` workflow will:
1. Build and sign a directly installable release APK (`7k-music-android.apk`).
2. Commit it to `public/apk/7k-music-android.apk` in your repository so the website automatically serves it.
3. Publish a GitHub Release with direct APK download and upload the workflow artifact.

## Build Locally with Android Studio
1. Open the `android/` folder in Android Studio.
2. Wait for Gradle sync to complete.
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Transfer and install `app-release.apk` or `app-debug.apk` on your Android phone.
