package app.zaphop.android

import android.app.Activity
import android.app.PendingIntent
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.TileService
import android.widget.Toast
import kotlin.concurrent.thread

/**
 * Sends without showing any screen. Three ways in: the text selection menu,
 * the share sheet, and "send clipboard" from the tile or the notification.
 */
class SendActivity : Activity() {
    private var clipboard = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val i = intent
        when (i.action) {
            Intent.ACTION_PROCESS_TEXT -> send(i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString())
            Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE ->
                if (i.hasExtra(Intent.EXTRA_STREAM)) handOver(i) else send(i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString())
            else -> clipboard = true
        }
    }

    /** Android only lets an app read the clipboard once it has focus. */
    override fun onWindowFocusChanged(focus: Boolean) {
        super.onWindowFocusChanged(focus)
        if (!focus || !clipboard) return
        clipboard = false
        val clip = getSystemService(ClipboardManager::class.java).primaryClip
        send(if (clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(this)?.toString() else null)
    }

    private fun send(text: String?) {
        val app = applicationContext
        val store = Store(app)
        when {
            store.token == null -> { startActivity(Intent(this, MainActivity::class.java)); say(app, "Set up ZapHop first") }
            text.isNullOrBlank() -> say(app, "Nothing copied")
            else -> thread {
                val result = try { Api(store).send(text); "Sent" } catch (e: ApiError) {
                    when (e.code) {
                        "no_recipient" -> "Add another device in ZapHop first"
                        "too_big" -> "That text is too long"
                        else -> "Not sent. Open ZapHop to check"
                    }
                } catch (_: Exception) { "Not sent. No connection" }
                say(app, result)
            }
        }
        finish()
    }

    /** Files need the interface, which picks the fastest road and shows progress. */
    private fun handOver(i: Intent) {
        startActivity(Intent(i).setClass(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    companion object {
        fun clipboard(context: Context): Intent = Intent(context, SendActivity::class.java).setAction("app.zaphop.CLIPBOARD")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)

        fun say(context: Context, text: String) =
            Handler(Looper.getMainLooper()).post { Toast.makeText(context, text, Toast.LENGTH_SHORT).show() }
    }
}

/** Quick Settings button: sends what you last copied. */
class SendTile : TileService() {
    override fun onClick() {
        val go = SendActivity.clipboard(this)
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 2, go, Notices.FLAGS))
        else @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated") startActivityAndCollapse(go)
    }
}
