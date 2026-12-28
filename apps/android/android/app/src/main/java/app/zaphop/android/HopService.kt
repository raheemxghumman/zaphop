package app.zaphop.android

import android.app.Service
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Receives text while the app is closed and puts it in the clipboard.
 *
 * Only one side listens at a time. When the interface is on screen it does the
 * work and this service stands by; when it goes away, it hands over to us.
 * The websocket part mirrors packages/core/src/realtime.ts.
 */
class HopService : Service() {
    private lateinit var store: Store
    private lateinit var api: Api
    private lateinit var notices: Notices
    private val thread = HandlerThread("hop").apply { start() }
    private val work = Handler(thread.looper)
    private val http = OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).build()
    private var socket: WebSocket? = null
    private var attempts = 0
    private val announced = HashSet<String>()

    /** The phone was asleep or offline, so look for anything missed. */
    private val woke = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { work.post { if (socket == null) connect() else pull() } }
    }
    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(n: Network) { work.post { attempts = 0; connect() } }
    }

    override fun onBind(i: Intent?) = null

    override fun onCreate() {
        super.onCreate()
        store = Store(this)
        api = Api(store)
        notices = Notices(this)
        ServiceCompat.startForeground(this, 1, notices.ready(),
            if (android.os.Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING else 0)
        ContextCompat.registerReceiver(this, woke, IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_NOT_EXPORTED)
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
    }

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        if (store.token == null || !store.background) { stopSelf(); return START_NOT_STICKY }
        work.post { connect() }
        return START_STICKY
    }

    override fun onDestroy() {
        unregisterReceiver(woke)
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        work.removeCallbacksAndMessages(null)
        work.post { socket?.cancel(); socket = null; thread.quitSafely() }
        super.onDestroy()
    }

    // Everything below runs on the "hop" thread -------------------------------

    private fun connect() {
        work.removeCallbacksAndMessages(null)
        socket?.cancel()
        socket = null
        if (interfaceOpen || store.token == null) return
        val channel = "realtime:${store.inbox}"
        val request = Request.Builder().url("${store.url.replaceFirst("http", "ws")}/realtime/v1/websocket?apikey=${store.key}&vsn=1.0.0").build()
        socket = http.newWebSocket(request, object : WebSocketListener() {
            private fun mine(ws: WebSocket, block: () -> Unit) = work.post { if (ws === socket) block() }

            override fun onOpen(ws: WebSocket, r: Response) {
                val config = JSONObject().put("broadcast", JSONObject().put("ack", false).put("self", false))
                    .put("presence", JSONObject().put("key", "")).put("private", false)
                ws.send(message(channel, "phx_join", JSONObject().put("config", config)))
                mine(ws) { beat() }
            }

            override fun onMessage(ws: WebSocket, text: String) {
                val m = JSONObject(text)
                if (m.optString("topic") != channel) return
                val p = m.optJSONObject("payload")
                when (m.optString("event")) {
                    "phx_reply" -> if (p?.optString("status") == "ok") mine(ws) { attempts = 0; pull() } else ws.cancel()
                    "broadcast" -> when (p?.optString("event")) {
                        "item" -> mine(ws) { pull() }
                        "revoked" -> { store.forget(); stopSelf() }
                    }
                    "phx_error", "phx_close" -> ws.cancel()
                }
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) { mine(ws) { again() } }
            override fun onFailure(ws: WebSocket, t: Throwable, r: Response?) { mine(ws) { again() } }
        })
    }

    private fun message(topic: String, event: String, payload: JSONObject) = JSONObject()
        .put("topic", topic).put("event", event).put("payload", payload).put("ref", "1").put("join_ref", "1").toString()

    private fun beat() {
        val ws = socket ?: return
        work.postDelayed({ if (ws === socket) { ws.send(message("phoenix", "heartbeat", JSONObject())); beat() } }, 25_000)
    }

    private fun again() {
        socket = null
        work.postDelayed({ connect() }, minOf(60_000L, 1000L shl minOf(attempts++, 6)))
    }

    private fun pull() {
        if (interfaceOpen) return
        try {
            val items = api.pull()
            val done = ArrayList<String>()
            for (n in 0 until items.length()) {
                val it = items.getJSONObject(n)
                val id = it.getString("id")
                val from = it.getJSONObject("from").getString("name")
                if (it.getString("kind") == "file") {
                    // Files are locked for the interface's keys, so opening the app collects them.
                    if (announced.add(id)) notices.arrived("File from $from", "Tap to get it.", id.hashCode())
                    continue
                }
                store.addReceived(it)
                done += id
                val mine = it.optString("spaceId") == store.home
                if (mine && store.autoCopy) copy(this, it.getString("body"))
                if (!it.optBoolean("auto")) notices.arrived("From $from", if (mine && store.autoCopy) "Copied. Ready to paste." else "Tap to see it.")
            }
            if (done.isNotEmpty()) api.ack(done)
        } catch (e: ApiError) {
            if (e.code == "bad_token") { store.forget(); stopSelf() }
        } catch (_: Exception) {
            // Offline. The next connection pulls again.
        }
    }

    companion object {
        /** True while the interface is on screen and receiving by itself. */
        @Volatile var interfaceOpen = false

        fun start(context: Context) {
            val store = Store(context)
            if (store.token == null || !store.background) return
            // Android may refuse when the app is far in the background; opening the app starts it again.
            runCatching { ContextCompat.startForegroundService(context, Intent(context, HopService::class.java)) }
        }

        fun stop(context: Context) { context.stopService(Intent(context, HopService::class.java)) }

        fun copy(context: Context, text: String) = Handler(Looper.getMainLooper()).post {
            context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("ZapHop", text))
        }
    }
}

/** Starts listening again after a restart or an update. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) HopService.start(context)
    }
}
