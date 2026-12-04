package ir.amirhesambandegan.sdk.platform

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import ir.amirhesambandegan.sdk.data.local.IrisDatabase
import ir.amirhesambandegan.sdk.data.local.IrisDatabaseConstructor
import ir.amirhesambandegan.sdk.model.IrisNotification
import ir.amirhesambandegan.sdk.service.IrisKeepAliveWorker
import ir.amirhesambandegan.sdk.service.IrisPushService
import kotlinx.coroutines.Dispatchers

actual class PlatformBridge(context: Context) {
    private val appContext: Context = context.applicationContext

    actual fun getDeviceModel(): String = "${Build.MANUFACTURER} ${Build.MODEL}"

    actual fun getPlatformName(): String = "ANDROID"

    actual fun getAppVersion(): String = runCatching {
        appContext.packageManager.getPackageInfo(appContext.packageName, 0).versionName ?: "1.0.0"
    }.getOrDefault("1.0.0")

    actual fun getPreferencesPath(): String =
        appContext.filesDir.resolve("iris_prefs.preferences_pb").absolutePath

    actual fun getDatabaseBuilder(): RoomDatabase.Builder<IrisDatabase> {
        val dbFile = appContext.getDatabasePath("iris_notifications.db")
        return Room.databaseBuilder<IrisDatabase>(
            context = appContext,
            name = dbFile.absolutePath,
            factory = IrisDatabaseConstructor::initialize
        )
            .setDriver(BundledSQLiteDriver())
            .setQueryCoroutineContext(Dispatchers.IO)
    }

    actual fun showSystemNotification(notification: IrisNotification) {
        val channelId = "iris_push_channel"
        val manager = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Iris Push Notifications",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Real-time notifications delivered via Iris engine"
            }
            manager.createNotificationChannel(channel)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(appContext, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) return

        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)
        val contentIntent = launchIntent?.let {
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            PendingIntent.getActivity(
                appContext,
                notification.messageId.hashCode(),
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val builder = NotificationCompat.Builder(appContext, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(notification.title)
            .setContentText(notification.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(notification.body))
            .setPriority(
                if (notification.priority == "HIGH") NotificationCompat.PRIORITY_HIGH
                else NotificationCompat.PRIORITY_DEFAULT
            )
            .setAutoCancel(true)
            .apply {
                if (contentIntent != null) setContentIntent(contentIntent)
            }

        NotificationManagerCompat.from(appContext)
            .notify(notification.messageId.hashCode(), builder.build())
    }

    actual fun ensureBackgroundServiceRunning() {
        val intent = Intent(appContext, IrisPushService::class.java)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appContext.startForegroundService(intent)
            } else {
                appContext.startService(intent)
            }
        }.onFailure {
            // Ignored if OS blocks foreground service start from background state;
            // periodic WorkManager keep-alive will still ensure reconnection.
        }
        IrisKeepAliveWorker.schedule(appContext)
    }
}
