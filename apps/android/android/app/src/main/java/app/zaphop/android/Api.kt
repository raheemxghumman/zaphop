package app.zaphop.android

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class ApiError(val code: String) : Exception(code)

/** The three server calls the native side makes. The interface makes all the others. */
class Api(private val store: Store) {
    fun send(text: String) {
        val id = rpc("send", JSONObject().put("p_body", text)).trim('"')
        // Wakes devices whose app is closed. Losing this is harmless.
        runCatching { post("${store.url}/functions/v1/hop/notify", JSONObject().put("token", store.token).put("item", id)) }
    }

    fun pull() = JSONArray(rpc("pull"))

    fun ack(ids: List<String>) { rpc("ack", JSONObject().put("p_items", JSONArray(ids))) }

    private fun rpc(name: String, args: JSONObject = JSONObject()): String {
        val token = store.token ?: throw ApiError("bad_token")
        return post("${store.url}/rest/v1/rpc/zh_$name", args.put("p_token", token))
    }

    private fun post(url: String, body: JSONObject): String {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 10_000
            c.readTimeout = 15_000
            c.doOutput = true
            c.setRequestProperty("content-type", "application/json")
            c.setRequestProperty("apikey", store.key)
            c.setRequestProperty("Authorization", "Bearer ${store.key}")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            if (c.responseCode < 300) return c.inputStream.bufferedReader().readText()
            val said = c.errorStream?.bufferedReader()?.readText().orEmpty()
            throw ApiError(runCatching { JSONObject(said).getString("message") }.getOrDefault("server"))
        } finally {
            c.disconnect()
        }
    }
}
