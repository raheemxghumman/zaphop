package app.zaphop.android

import android.Manifest
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.view.WindowManager
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/** What the shared interface can ask Android to do. The other half is apps/web/src/platform/android.ts. */
@CapacitorPlugin(name = "Hop", permissions = [Permission(alias = "notices", strings = [Manifest.permission.POST_NOTIFICATIONS])])
class HopPlugin : Plugin() {
    private lateinit var store: Store
    private lateinit var notices: Notices
    private val disk = Executors.newSingleThreadExecutor()
    private val savers = ConcurrentHashMap<Int, Saver>()
    private val next = AtomicInteger()
    private var shared = JSArray()
    private var link: String? = null

    override fun load() {
        store = Store(context)
        notices = Notices(context)
        // File bytes skip the normal bridge, which would turn them into text.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)) {
            WebViewCompat.addWebMessageListener(bridge.webView, "zaphopBytes", setOf("https://localhost")) { _, message, _, mainFrame, reply ->
                if (!mainFrame || message.type != WebMessageCompat.TYPE_ARRAY_BUFFER) return@addWebMessageListener
                val b = ByteBuffer.wrap(message.arrayBuffer)
                disk.execute {
                    val seq = b.int
                    val answer = try { write(b.int, b.int, b.double.toLong(), b.slice()); "$seq" } catch (e: Exception) { "$seq!" }
                    activity.runOnUiThread { runCatching { reply.postMessage(answer) } }
                }
            }
        }
    }

    private fun write(saver: Int, file: Int, offset: Long, data: ByteBuffer) =
        (savers[saver] ?: throw IllegalStateException()).write(file, offset, data)

    private fun off(call: PluginCall, block: () -> JSObject?) = disk.execute {
        try { block()?.let(call::resolve) ?: call.resolve() } catch (e: Exception) { call.reject(e.message ?: "failed") }
    }

    // Identity and background work ---------------------------------------------

    @PluginMethod
    fun info(call: PluginCall) = call.resolve(JSObject()
        .put("name", Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL)
        .put("background", store.background)
        .put("tile", Build.VERSION.SDK_INT >= 33)
        .put("bytes", WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)))

    /** Called whenever the identity or a relevant setting changes. No token means signed out. */
    @PluginMethod
    fun identity(call: PluginCall) {
        val token = call.getString("token")
        store.save(call.getString("url")!!, call.getString("key")!!, token, call.getString("inbox", "")!!, call.getString("home", "")!!, call.getBoolean("autoCopy", true)!!)
        if (token == null) { store.forget(); HopService.stop(context) } else HopService.start(context)
        call.resolve()
    }

    @PluginMethod
    fun background(call: PluginCall) {
        store.background = call.getBoolean("on", true)!!
        if (store.background) HopService.start(context) else HopService.stop(context)
        call.resolve()
    }

    /** The interface is on screen: stand by, and give it what arrived meanwhile. */
    @PluginMethod
    fun takeOver(call: PluginCall) {
        HopService.interfaceOpen = true
        call.resolve(JSObject().put("items", store.takeReceived()))
    }

    /** The interface is gone: the service listens from here. */
    @PluginMethod
    fun handOver(call: PluginCall) { listen(); call.resolve() }

    private fun listen() { HopService.interfaceOpen = false; HopService.start(context) }
    override fun handleOnDestroy() = listen()

    // Clipboard, notifications, screen -----------------------------------------

    @PluginMethod
    fun copy(call: PluginCall) { HopService.copy(context, call.getString("text", "")!!); call.resolve() }

    @PluginMethod
    fun notify(call: PluginCall) { notices.arrived(call.getString("title", "")!!, call.getString("body", "")!!); call.resolve() }

    @PluginMethod
    fun askNotices(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notices") == com.getcapacitor.PermissionState.GRANTED) return call.resolve(JSObject().put("ok", true))
        requestPermissionForAlias("notices", call, "asked")
    }

    @PermissionCallback
    private fun asked(call: PluginCall) = call.resolve(JSObject().put("ok", getPermissionState("notices") == com.getcapacitor.PermissionState.GRANTED))

    @PluginMethod
    fun awake(call: PluginCall) {
        val on = call.getBoolean("on", false)!!
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        call.resolve()
    }

    @PluginMethod
    fun addTile(call: PluginCall) {
        if (Build.VERSION.SDK_INT < 33) return call.reject("unsupported")
        context.getSystemService(StatusBarManager::class.java).requestAddTileService(
            ComponentName(context, SendTile::class.java), "Send clipboard", Icon.createWithResource(context, R.drawable.ic_zap), context.mainExecutor) { call.resolve() }
    }

    // Files ---------------------------------------------------------------------

    @PluginMethod
    fun saveBegin(call: PluginCall) = off(call) {
        val list = call.getArray("files").toList<org.json.JSONObject>()
        val id = next.incrementAndGet()
        savers[id] = Saver(context, list.map { Triple(it.getString("name"), it.optString("type"), it.getLong("size")) })
        JSObject().put("id", id)
    }

    /** Slower path for old WebViews that cannot pass bytes directly. */
    @PluginMethod
    fun saveWrite(call: PluginCall) = off(call) {
        write(call.getInt("id")!!, call.getInt("file")!!, call.getDouble("offset")!!.toLong(), ByteBuffer.wrap(Base64.decode(call.getString("data"), Base64.NO_WRAP)))
        null
    }

    @PluginMethod
    fun saveEnd(call: PluginCall) = off(call) {
        val saver = savers.remove(call.getInt("id")!!) ?: return@off JSObject()
        if (call.getBoolean("keep", true)!!) JSObject().put("uris", JSArray(saver.finish())) else { saver.abort(); JSObject() }
    }

    @PluginMethod
    fun open(call: PluginCall) = view(call, Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(call.getString("uri")), call.getString("type")?.ifBlank { null } ?: "*/*"))

    @PluginMethod
    fun share(call: PluginCall) {
        val uris = ArrayList(call.getArray("uris").toList<String>().map(Uri::parse))
        val i = if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
        else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        view(call, Intent.createChooser(i.setType(if (uris.size == 1) call.getString("type")?.ifBlank { null } ?: "*/*" else "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null))
    }

    private fun view(call: PluginCall, i: Intent) = try {
        activity.startActivity(i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); call.resolve()
    } catch (_: Exception) { call.reject("no_app") }

    // Files shared to ZapHop from another app -------------------------------------

    @PluginMethod
    fun takeShared(call: PluginCall) { call.resolve(JSObject().put("files", shared)); shared = JSArray() }

    /** A join link that opened the app, as a path like /join/K7M2QX. */
    @PluginMethod
    fun takeLink(call: PluginCall) { call.resolve(JSObject().put("path", link)); link = null }

    override fun handleOnNewIntent(i: Intent) { super.handleOnNewIntent(i); receive(i) }

    fun receive(i: Intent) {
        if (i.action == Intent.ACTION_VIEW) { link = i.data?.path; return notifyListeners("link", JSObject()) }
        @Suppress("DEPRECATION")
        val uris: List<Uri> = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(i.getParcelableExtra(Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE -> i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
            else -> return
        }
        for (u in uris.filter { it.scheme == "content" }) runCatching {
            context.contentResolver.query(u, null, null, null, null)!!.use { c ->
                c.moveToFirst()
                val name = c.getColumnIndex(OpenableColumns.DISPLAY_NAME).let { n -> if (n >= 0) c.getString(n) else null } ?: "file"
                shared.put(JSObject().put("uri", u.toString()).put("name", name).put("type", context.contentResolver.getType(u) ?: ""))
            }
        }
        if (uris.isNotEmpty()) notifyListeners("shared", JSObject())
    }
}
