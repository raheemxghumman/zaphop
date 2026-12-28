package app.zaphop.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import com.getcapacitor.BridgeActivity

/** Hosts the shared interface. */
class MainActivity : BridgeActivity() {
    override fun onCreate(state: Bundle?) {
        registerPlugin(HopPlugin::class.java)
        super.onCreate(state)
        // Reopening from the recents list must not send the same files again.
        val again = state != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
        if (!again) (bridge.getPlugin("Hop")?.instance as? HopPlugin)?.receive(intent)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (bridge.webView.canGoBack()) bridge.webView.goBack() else moveTaskToBack(true)
            }
        })
    }
}
