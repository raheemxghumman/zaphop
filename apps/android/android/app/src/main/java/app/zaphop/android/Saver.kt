package app.zaphop.android

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import java.io.FileOutputStream
import java.io.IOException
import java.nio.ByteBuffer

/** One incoming transfer, written piece by piece into Download/ZapHop. */
class Saver(private val context: Context, files: List<Triple<String, String, Long>>) {
    private class Target(val uri: Uri, var left: Long) { var fd: ParcelFileDescriptor? = null }

    private val targets = ArrayList<Target>()

    init {
        try {
            for ((name, type, size) in files) {
                val about = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]"), "_").trimStart('.').ifBlank { "file" })
                    if (type.isNotBlank()) put(MediaStore.Downloads.MIME_TYPE, type)
                    put(MediaStore.Downloads.RELATIVE_PATH, "Download/ZapHop")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about) ?: throw IOException("disk")
                targets += Target(uri, size)
            }
        } catch (e: Exception) { abort(); throw e }
    }

    /** Pieces may come out of order, because three lanes carry them. */
    @Synchronized
    fun write(file: Int, offset: Long, data: ByteBuffer) {
        val t = targets[file]
        val fd = t.fd ?: (context.contentResolver.openFileDescriptor(t.uri, "rw") ?: throw IOException("disk")).also { t.fd = it }
        t.left -= data.remaining()
        // Not closed on purpose: that would close the descriptor with it.
        val channel = FileOutputStream(fd.fileDescriptor).channel
        var at = offset
        while (data.hasRemaining()) at += channel.write(data, at)
        if (t.left <= 0) { fd.close(); t.fd = null }
    }

    @Synchronized
    fun finish(): List<String> = targets.map { t ->
        t.fd?.close(); t.fd = null
        context.contentResolver.update(t.uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
        t.uri.toString()
    }

    @Synchronized
    fun abort() = targets.forEach { t ->
        runCatching { t.fd?.close() }
        runCatching { context.contentResolver.delete(t.uri, null, null) }
    }
}
