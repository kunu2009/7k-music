package com.music7k.app

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Size
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class LocalTrack(
    val id: String,
    val contentUri: Uri,
    val title: String,
    val artist: String,
    val album: String,
    val durationMs: Long,
    val sizeBytes: Long,
    val dateAddedSec: Long,
    val mimeType: String,
    val isAppDownload: Boolean,
    val isSafImport: Boolean = false
)

enum class LocalSortMode(val label: String) {
    RECENT("Recent"),
    TITLE("Title"),
    ARTIST("Artist"),
    DURATION("Duration")
}

object LocalAudioRepository {
    const val DOWNLOAD_SUBFOLDER = "7K Music"
    private const val PREFS_IMPORTS = "7k_local_imports"
    private const val KEY_IMPORT_URIS = "saf_uris_json"
    private val artworkCache = object : LinkedHashMap<String, Bitmap>(32, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Bitmap>?): Boolean {
            return size > 28
        }
    }

    fun getAllTracks(context: Context): List<LocalTrack> {
        val result = ArrayList<LocalTrack>()
        val seenUris = HashSet<String>()

        // 1. Scan MediaStore audio files (requires READ_MEDIA_AUDIO on API 33+, READ_EXTERNAL_STORAGE on <=32)
        try {
            val collection: Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            } else {
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            }

            val projectionList = mutableListOf(
                MediaStore.Audio.Media._ID,
                MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.ARTIST,
                MediaStore.Audio.Media.ALBUM,
                MediaStore.Audio.Media.DURATION,
                MediaStore.Audio.Media.SIZE,
                MediaStore.Audio.Media.DATE_ADDED,
                MediaStore.Audio.Media.MIME_TYPE,
                MediaStore.Audio.Media.IS_MUSIC
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                projectionList.add(MediaStore.Audio.Media.RELATIVE_PATH)
            } else {
                @Suppress("DEPRECATION")
                projectionList.add(MediaStore.Audio.Media.DATA)
            }

            val sortOrder = "${MediaStore.Audio.Media.DATE_ADDED} DESC"

            context.contentResolver.query(
                collection,
                projectionList.toTypedArray(),
                null,
                null,
                sortOrder
            )?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                val titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
                val displayNameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
                val artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
                val albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
                val durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_ADDED)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE)
                val isMusicCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.IS_MUSIC)
                val pathCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                } else {
                    @Suppress("DEPRECATION")
                    cursor.getColumnIndex(MediaStore.Audio.Media.DATA)
                }

                while (cursor.moveToNext()) {
                    val mime = cursor.getString(mimeCol) ?: ""
                    val isMusic = cursor.getInt(isMusicCol) != 0
                    val durationMs = cursor.getLong(durationCol).coerceAtLeast(0L)
                    val sizeBytes = cursor.getLong(sizeCol).coerceAtLeast(0L)
                    val rawPath = if (pathCol >= 0) cursor.getString(pathCol) ?: "" else ""
                    val isAppDownload = rawPath.contains(DOWNLOAD_SUBFOLDER, ignoreCase = true)

                    // Skip very short system sounds/notifications unless saved in our Downloads folder
                    if (!isAppDownload && !isMusic && !mime.startsWith("audio/")) continue
                    if (!isAppDownload && durationMs in 1L..3000L) continue
                    if (sizeBytes == 0L) continue

                    val id = cursor.getLong(idCol)
                    val uri = ContentUris.withAppendedId(collection, id)
                    val uriKey = uri.toString()
                    if (!seenUris.add(uriKey)) continue

                    val displayName = cursor.getString(displayNameCol) ?: "Audio Track"
                    val rawTitle = cursor.getString(titleCol)?.trim().orEmpty()
                    val title = if (rawTitle.isNotBlank() && !rawTitle.equals("<unknown>", ignoreCase = true)) {
                        rawTitle
                    } else {
                        stripExtension(displayName)
                    }

                    val rawArtist = cursor.getString(artistCol)?.trim().orEmpty()
                    val artist = if (rawArtist.isNotBlank() && !rawArtist.equals("<unknown>", ignoreCase = true)) {
                        rawArtist
                    } else if (isAppDownload) {
                        "7K Downloads"
                    } else {
                        "Local Artist"
                    }

                    val rawAlbum = cursor.getString(albumCol)?.trim().orEmpty()
                    val album = if (rawAlbum.isNotBlank() && !rawAlbum.equals("<unknown>", ignoreCase = true)) {
                        rawAlbum
                    } else {
                        "On Device"
                    }

                    val dateAdded = cursor.getLong(dateCol).coerceAtLeast(0L)

                    result.add(
                        LocalTrack(
                            id = "ms_$id",
                            contentUri = uri,
                            title = title,
                            artist = artist,
                            album = album,
                            durationMs = durationMs,
                            sizeBytes = sizeBytes,
                            dateAddedSec = dateAdded,
                            mimeType = mime,
                            isAppDownload = isAppDownload,
                            isSafImport = false
                        )
                    )
                }
            }
        } catch (_: SecurityException) {
            // Permission not granted yet; SAF imports below still work.
        } catch (_: Exception) {
            // Ignore malformed MediaStore rows.
        }

        // 2. Include user-picked SAF audio files (works without broad storage permissions)
        val safEntries = loadSafImports(context)
        val validSafEntries = ArrayList<JSONObject>()
        var safChanged = false

        for (entry in safEntries) {
            val uriStr = entry.optString("uri")
            if (uriStr.isBlank()) {
                safChanged = true
                continue
            }
            val uri = Uri.parse(uriStr)
            if (seenUris.contains(uriStr)) {
                validSafEntries.add(entry)
                continue
            }
            val track = readTrackFromUri(context, uri, entry)
            if (track != null) {
                seenUris.add(uriStr)
                result.add(track)
                validSafEntries.add(entry)
            } else {
                safChanged = true
            }
        }

        if (safChanged) {
            saveSafImports(context, validSafEntries)
        }

        // 3. Also check legacy public app folder directly on pre-Q if needed
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            try {
                @Suppress("DEPRECATION")
                val folder = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC),
                    DOWNLOAD_SUBFOLDER
                )
                if (folder.exists() && folder.isDirectory) {
                    val files = folder.listFiles()?.filter { it.isFile && isAudioFilename(it.name) }.orEmpty()
                    for (file in files) {
                        val uri = Uri.fromFile(file)
                        if (seenUris.contains(uri.toString())) continue
                        val alreadyInList = result.any {
                            it.isAppDownload && it.title.equals(stripExtension(file.name), ignoreCase = true)
                        }
                        if (alreadyInList) continue
                        seenUris.add(uri.toString())
                        result.add(
                            LocalTrack(
                                id = "file_${file.name.hashCode()}",
                                contentUri = uri,
                                title = stripExtension(file.name),
                                artist = "7K Downloads",
                                album = DOWNLOAD_SUBFOLDER,
                                durationMs = 0L,
                                sizeBytes = file.length(),
                                dateAddedSec = file.lastModified() / 1000L,
                                mimeType = guessMimeFromName(file.name),
                                isAppDownload = true,
                                isSafImport = false
                            )
                        )
                    }
                }
            } catch (_: Exception) {
            }
        }

        return result
    }

    fun sortTracks(tracks: List<LocalTrack>, mode: LocalSortMode): List<LocalTrack> {
        return when (mode) {
            LocalSortMode.RECENT -> tracks.sortedByDescending { it.dateAddedSec }
            LocalSortMode.TITLE -> tracks.sortedBy { it.title.lowercase() }
            LocalSortMode.ARTIST -> tracks.sortedWith(
                compareBy({ it.artist.lowercase() }, { it.title.lowercase() })
            )
            LocalSortMode.DURATION -> tracks.sortedByDescending { it.durationMs }
        }
    }

    fun addSafImport(context: Context, uri: Uri): LocalTrack? {
        val current = loadSafImports(context).toMutableList()
        val uriStr = uri.toString()
        val existing = current.firstOrNull { it.optString("uri") == uriStr }
        if (existing != null) {
            return readTrackFromUri(context, uri, existing)
        }

        val info = probeUriMetadata(context, uri)
        val obj = JSONObject().apply {
            put("uri", uriStr)
            put("title", info.title)
            put("artist", info.artist)
            put("album", info.album)
            put("durationMs", info.durationMs)
            put("sizeBytes", info.sizeBytes)
            put("dateAddedSec", System.currentTimeMillis() / 1000L)
            put("mimeType", info.mimeType)
        }
        current.add(0, obj)
        saveSafImports(context, current)
        return readTrackFromUri(context, uri, obj)
    }

    fun removeSafImport(context: Context, uri: Uri) {
        val uriStr = uri.toString()
        val remaining = loadSafImports(context).filter { it.optString("uri") != uriStr }
        saveSafImports(context, remaining)
    }

    fun deleteTrack(context: Context, track: LocalTrack): Boolean {
        return try {
            if (track.isSafImport) {
                removeSafImport(context, track.contentUri)
                artworkCache.remove(track.id)
                true
            } else if (track.contentUri.scheme == "file") {
                val path = track.contentUri.path ?: return false
                val ok = File(path).delete()
                if (ok) artworkCache.remove(track.id)
                ok
            } else {
                val rows = context.contentResolver.delete(track.contentUri, null, null)
                if (rows > 0) artworkCache.remove(track.id)
                rows > 0
            }
        } catch (_: Exception) {
            false
        }
    }

    fun loadAlbumArt(context: Context, track: LocalTrack, maxSize: Int = 512): Bitmap? {
        synchronized(artworkCache) {
            artworkCache[track.id]?.let { cached ->
                if (!cached.isRecycled) return cached
            }
        }

        var bmp: Bitmap? = null

        // Strategy 1: System thumbnail loader on Android 10+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && track.contentUri.scheme == "content") {
            try {
                bmp = context.contentResolver.loadThumbnail(
                    track.contentUri,
                    Size(maxSize, maxSize),
                    null
                )
            } catch (_: Exception) {
            }
        }

        // Strategy 2: Embedded ID3/MP4 cover art via MediaMetadataRetriever
        if (bmp == null) {
            val retriever = MediaMetadataRetriever()
            try {
                val filePath = track.contentUri.path
                if (track.contentUri.scheme == "file" && filePath != null) {
                    retriever.setDataSource(filePath)
                } else {
                    retriever.setDataSource(context, track.contentUri)
                }
                val bytes = retriever.embeddedPicture
                if (bytes != null && bytes.isNotEmpty()) {
                    bmp = decodeSampledBitmap(bytes, maxSize)
                }
            } catch (_: Exception) {
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                }
            }
        }

        if (bmp != null) {
            synchronized(artworkCache) {
                artworkCache[track.id] = bmp
            }
        }
        return bmp
    }

    private fun decodeSampledBitmap(data: ByteArray, reqSize: Int): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
            var inSampleSize = 1
            while (bounds.outWidth / inSampleSize > reqSize * 2 ||
                bounds.outHeight / inSampleSize > reqSize * 2
            ) {
                inSampleSize *= 2
            }
            val opts = BitmapFactory.Options().apply {
                this.inSampleSize = inSampleSize
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            BitmapFactory.decodeByteArray(data, 0, data.size, opts)
        } catch (_: Exception) {
            null
        }
    }

    private fun readTrackFromUri(context: Context, uri: Uri, cached: JSONObject): LocalTrack? {
        return try {
            context.contentResolver.openFileDescriptor(uri, "r")?.use {
                // Verify file is still readable
            } ?: return null

            LocalTrack(
                id = "saf_${uri.toString().hashCode()}",
                contentUri = uri,
                title = cached.optString("title").ifBlank { "Imported Track" },
                artist = cached.optString("artist").ifBlank { "Imported Audio" },
                album = cached.optString("album").ifBlank { "Imported" },
                durationMs = cached.optLong("durationMs", 0L).coerceAtLeast(0L),
                sizeBytes = cached.optLong("sizeBytes", 0L).coerceAtLeast(0L),
                dateAddedSec = cached.optLong("dateAddedSec", System.currentTimeMillis() / 1000L),
                mimeType = cached.optString("mimeType").ifBlank { "audio/*" },
                isAppDownload = false,
                isSafImport = true
            )
        } catch (_: Exception) {
            null
        }
    }

    private data class ProbedMeta(
        val title: String,
        val artist: String,
        val album: String,
        val durationMs: Long,
        val sizeBytes: Long,
        val mimeType: String
    )

    private fun probeUriMetadata(context: Context, uri: Uri): ProbedMeta {
        var displayName = "Imported Track"
        var sizeBytes = 0L
        try {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (nameIdx >= 0) {
                        displayName = cursor.getString(nameIdx) ?: displayName
                    }
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        sizeBytes = cursor.getLong(sizeIdx).coerceAtLeast(0L)
                    }
                }
            }
        } catch (_: Exception) {
        }

        var title = stripExtension(displayName)
        var artist = "Imported Audio"
        var album = "Imported"
        var durationMs = 0L
        val mimeType = context.contentResolver.getType(uri) ?: "audio/*"

        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)
                ?.trim()?.takeIf { it.isNotBlank() }?.let { title = it }
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)
                ?.trim()?.takeIf { it.isNotBlank() }?.let { artist = it }
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)
                ?.trim()?.takeIf { it.isNotBlank() }?.let { album = it }
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                ?.toLongOrNull()?.takeIf { it > 0L }?.let { durationMs = it }
        } catch (_: Exception) {
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }

        return ProbedMeta(title, artist, album, durationMs, sizeBytes, mimeType)
    }

    private fun loadSafImports(context: Context): List<JSONObject> {
        val prefs = context.getSharedPreferences(PREFS_IMPORTS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_IMPORT_URIS, "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun saveSafImports(context: Context, entries: List<JSONObject>) {
        val arr = JSONArray()
        for (entry in entries) arr.put(entry)
        context.getSharedPreferences(PREFS_IMPORTS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_IMPORT_URIS, arr.toString())
            .apply()
    }

    fun stripExtension(name: String): String {
        val dot = name.lastIndexOf('.')
        return if (dot > 0) name.substring(0, dot).trim() else name.trim()
    }

    fun isAudioFilename(name: String): Boolean {
        val lower = name.lowercase()
        return lower.endsWith(".mp3") ||
            lower.endsWith(".m4a") ||
            lower.endsWith(".flac") ||
            lower.endsWith(".wav") ||
            lower.endsWith(".ogg") ||
            lower.endsWith(".aac") ||
            lower.endsWith(".opus") ||
            lower.endsWith(".webm")
    }

    fun guessMimeFromName(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".mp3") -> "audio/mpeg"
            lower.endsWith(".m4a") -> "audio/mp4"
            lower.endsWith(".flac") -> "audio/flac"
            lower.endsWith(".wav") -> "audio/wav"
            lower.endsWith(".ogg") -> "audio/ogg"
            lower.endsWith(".aac") -> "audio/aac"
            lower.endsWith(".opus") -> "audio/opus"
            lower.endsWith(".webm") -> "audio/webm"
            else -> "audio/*"
        }
    }

    fun formatDuration(ms: Long): String {
        if (ms <= 0L) return "0:00"
        val totalSec = ms / 1000L
        val mins = totalSec / 60L
        val secs = totalSec % 60L
        return if (mins >= 60L) {
            val hrs = mins / 60L
            val remMins = mins % 60L
            String.format("%d:%02d:%02d", hrs, remMins, secs)
        } else {
            String.format("%d:%02d", mins, secs)
        }
    }

    fun formatFileSize(bytes: Long): String {
        if (bytes <= 0L) return ""
        val mb = bytes / (1024.0 * 1024.0)
        return if (mb >= 1.0) {
            String.format("%.1f MB", mb)
        } else {
            val kb = (bytes / 1024.0).coerceAtLeast(1.0)
            String.format("%.0f KB", kb)
        }
    }
}
