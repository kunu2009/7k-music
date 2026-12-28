package com.music7k.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import org.json.JSONArray
import org.json.JSONObject

data class DownloadEntry(
    val downloadId: Long,
    val title: String,
    val fileName: String,
    val url: String,
    val status: Int,
    val bytesDownloaded: Long,
    val bytesTotal: Long
)

sealed class EnqueueDownloadResult {
    data class Success(val downloadId: Long, val fileName: String) : EnqueueDownloadResult()
    data class Error(val message: String) : EnqueueDownloadResult()
}

object AudioDownloadHelper {
    private const val PREFS_NAME = "7k_audio_downloads"
    private const val KEY_ENTRIES = "entries_json"

    private val SUPPORTED_EXTENSIONS = listOf(
        ".mp3", ".m4a", ".flac", ".wav", ".ogg", ".aac", ".opus", ".webm"
    )

    private val UNSUPPORTED_STREAM_HOSTS = listOf(
        "youtube.com",
        "youtu.be",
        "music.youtube.com",
        "spotify.com",
        "open.spotify.com",
        "music.apple.com",
        "tidal.com",
        "deezer.com"
    )

    /**
     * Lightweight native audio downloader using Android's built-in DownloadManager.
     * Supports direct audio file URLs (.mp3, .m4a, .flac, .wav, .ogg, .aac, .opus)
     * from royalty-free libraries, podcasts, Creative Commons sources, or user-owned hosts.
     */
    fun enqueueDirectAudioDownload(
        context: Context,
        rawUrl: String,
        customTitle: String
    ): EnqueueDownloadResult {
        val trimmedUrl = rawUrl.trim()
        if (trimmedUrl.isBlank()) {
            return EnqueueDownloadResult.Error("Paste a direct audio file link first.")
        }

        val uri = try {
            Uri.parse(trimmedUrl)
        } catch (_: Exception) {
            return EnqueueDownloadResult.Error("That link does not look like a valid URL.")
        }

        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "https" && scheme != "http") {
            return EnqueueDownloadResult.Error("Only HTTPS/HTTP direct audio links are supported.")
        }

        val host = uri.host?.lowercase().orEmpty()
        if (host.isBlank()) {
            return EnqueueDownloadResult.Error("Invalid download host.")
        }

        if (UNSUPPORTED_STREAM_HOSTS.any { host == it || host.endsWith(".$it") }) {
            return EnqueueDownloadResult.Error(
                "Streaming service pages aren't supported for ripping. Paste a direct audio file link (.mp3, .m4a, .flac, .wav, .ogg) instead."
            )
        }

        val pathPart = uri.lastPathSegment?.lowercase().orEmpty()
        val detectedExt = SUPPORTED_EXTENSIONS.firstOrNull { pathPart.endsWith(it) } ?: ".mp3"
        val fallbackBase = uri.lastPathSegment
            ?.let { LocalAudioRepository.stripExtension(it) }
            ?.takeIf { it.isNotBlank() }
            ?: "7k_audio_${System.currentTimeMillis() / 1000L}"

        val baseTitle = customTitle.trim().ifBlank { fallbackBase }
        val safeBase = sanitizeFileName(baseTitle)
        val safeFileName = if (SUPPORTED_EXTENSIONS.any { safeBase.lowercase().endsWith(it) }) {
            safeBase
        } else {
            "$safeBase$detectedExt"
        }

        return try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val request = DownloadManager.Request(uri).apply {
                setTitle(baseTitle)
                setDescription("Saving to Music/${LocalAudioRepository.DOWNLOAD_SUBFOLDER}")
                setMimeType(LocalAudioRepository.guessMimeFromName(safeFileName))
                setAllowedNetworkTypes(
                    DownloadManager.Request.NETWORK_WIFI or DownloadManager.Request.NETWORK_MOBILE
                )
                setAllowedOverMetered(true)
                setAllowedOverRoaming(false)
                setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                )
                setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_MUSIC,
                    "${LocalAudioRepository.DOWNLOAD_SUBFOLDER}/$safeFileName"
                )
            }

            val downloadId = dm.enqueue(request)
            saveEntry(
                context = context,
                downloadId = downloadId,
                title = baseTitle,
                fileName = safeFileName,
                url = trimmedUrl
            )
            EnqueueDownloadResult.Success(downloadId, safeFileName)
        } catch (e: SecurityException) {
            EnqueueDownloadResult.Error(
                "Storage permission is required on this Android version to save downloads."
            )
        } catch (e: Exception) {
            EnqueueDownloadResult.Error(
                e.localizedMessage?.takeIf { it.isNotBlank() }
                    ?: "Could not start download. Check the link and try again."
            )
        }
    }

    fun getTrackedDownloads(context: Context): List<DownloadEntry> {
        val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val stored = loadEntries(context)
        if (stored.isEmpty()) return emptyList()

        val result = ArrayList<DownloadEntry>()
        for (obj in stored) {
            val id = obj.optLong("id", -1L)
            if (id <= 0L) continue
            val title = obj.optString("title", "Audio")
            val fileName = obj.optString("fileName", "audio.mp3")
            val url = obj.optString("url", "")

            var status = DownloadManager.STATUS_FAILED
            var downloaded = 0L
            var total = 0L

            try {
                val query = DownloadManager.Query().setFilterById(id)
                dm.query(query)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val sIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS)
                        val dIdx = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                        val tIdx = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                        if (sIdx >= 0) status = cursor.getInt(sIdx)
                        if (dIdx >= 0) downloaded = cursor.getLong(dIdx).coerceAtLeast(0L)
                        if (tIdx >= 0) total = cursor.getLong(tIdx).coerceAtLeast(0L)
                    } else {
                        status = DownloadManager.STATUS_SUCCESSFUL
                    }
                }
            } catch (_: Exception) {
            }

            result.add(
                DownloadEntry(
                    downloadId = id,
                    title = title,
                    fileName = fileName,
                    url = url,
                    status = status,
                    bytesDownloaded = downloaded,
                    bytesTotal = total
                )
            )
        }
        return result
    }

    fun removeEntry(context: Context, downloadId: Long) {
        try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.remove(downloadId)
        } catch (_: Exception) {
        }
        val filtered = loadEntries(context).filter { it.optLong("id", -1L) != downloadId }
        saveEntries(context, filtered)
    }

    fun clearCompletedEntries(context: Context) {
        val active = getTrackedDownloads(context)
            .filter {
                it.status == DownloadManager.STATUS_RUNNING ||
                    it.status == DownloadManager.STATUS_PENDING ||
                    it.status == DownloadManager.STATUS_PAUSED
            }
            .map { it.downloadId }
            .toSet()
        val kept = loadEntries(context).filter { active.contains(it.optLong("id", -1L)) }
        saveEntries(context, kept)
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw
            .replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_")
            .replace("..", "_")
            .trim()
            .trim('.')
            .take(80)
        return cleaned.ifBlank { "7k_audio_${System.currentTimeMillis() / 1000L}" }
    }

    private fun saveEntry(
        context: Context,
        downloadId: Long,
        title: String,
        fileName: String,
        url: String
    ) {
        val entries = loadEntries(context).toMutableList()
        val obj = JSONObject().apply {
            put("id", downloadId)
            put("title", title)
            put("fileName", fileName)
            put("url", url)
        }
        entries.add(0, obj)
        saveEntries(context, entries.take(30))
    }

    private fun loadEntries(context: Context): List<JSONObject> {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_ENTRIES, "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun saveEntries(context: Context, entries: List<JSONObject>) {
        val arr = JSONArray()
        for (entry in entries) arr.put(entry)
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ENTRIES, arr.toString())
            .apply()
    }
}
