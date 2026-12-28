package app.zaphop.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * The few facts the native side needs when the interface is not running.
 * Kept in private storage and excluded from backups.
 */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("hop", Context.MODE_PRIVATE)

    val url get() = prefs.getString("url", "")!!
    val key get() = prefs.getString("key", "")!!
    val token get() = prefs.getString("token", null)
    val inbox get() = prefs.getString("inbox", "")!!
    /** The space of your own devices. Only those may write to the clipboard. */
    val home get() = prefs.getString("home", "")!!
    val autoCopy get() = prefs.getBoolean("autoCopy", true)

    /** Receive in the background, without the app being open. */
    var background: Boolean
        get() = prefs.getBoolean("background", true)
        set(on) = prefs.edit().putBoolean("background", on).apply()

    fun save(url: String, key: String, token: String?, inbox: String, home: String, autoCopy: Boolean) =
        prefs.edit().putString("url", url).putString("key", key).putString("token", token)
            .putString("inbox", inbox).putString("home", home).putBoolean("autoCopy", autoCopy).apply()

    fun forget() = prefs.edit().remove("token").remove("received").apply()

    /** Text that arrived while the interface was closed. It collects this on opening. */
    @Synchronized
    fun addReceived(item: JSONObject) {
        val all = JSONArray(prefs.getString("received", "[]"))
        all.put(item)
        while (all.length() > 100) all.remove(0)
        prefs.edit().putString("received", all.toString()).commit()
    }

    @Synchronized
    fun takeReceived(): JSONArray {
        val all = JSONArray(prefs.getString("received", "[]"))
        prefs.edit().remove("received").commit()
        return all
    }
}
