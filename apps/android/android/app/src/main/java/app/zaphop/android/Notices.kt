package app.zaphop.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat

/** Every notification ZapHop shows. */
class Notices(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    init {
        manager.createNotificationChannels(listOf(
            NotificationChannel(READY, "Ready to receive", NotificationManager.IMPORTANCE_MIN).apply {
                description = "Shown while ZapHop receives in the background. You can hide it."
                setShowBadge(false)
            },
            NotificationChannel(ARRIVED, "Things you receive", NotificationManager.IMPORTANCE_DEFAULT),
        ))
    }

    fun ready(): Notification = NotificationCompat.Builder(context, READY)
        .setSmallIcon(R.drawable.ic_zap)
        .setContentTitle("Ready to paste")
        .setContentText("Text from your devices lands in the clipboard.")
        .setContentIntent(open())
        .addAction(0, "Send clipboard", PendingIntent.getActivity(context, 1, SendActivity.clipboard(context), FLAGS))
        .setOngoing(true).setSilent(true).setShowWhen(false)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()

    fun arrived(title: String, body: String, id: Int = title.hashCode()) {
        if (!manager.areNotificationsEnabled()) return
        manager.notify(id, NotificationCompat.Builder(context, ARRIVED)
            .setSmallIcon(R.drawable.ic_zap).setColor(0xFFFF5A1F.toInt())
            .setContentTitle(title).setContentText(body)
            .setContentIntent(open()).setAutoCancel(true).build())
    }

    private fun open() = PendingIntent.getActivity(context, 0,
        Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)

    companion object {
        const val READY = "ready"
        const val ARRIVED = "arrived"
        const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    }
}
