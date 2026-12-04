package ir.amirhesambandegan.sdk.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class IrisBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == Intent.ACTION_BOOT_COMPLETED) {
            val serviceIntent = Intent(context, IrisPushService::class.java)
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent)
                } else {
                    context.startService(serviceIntent)
                }
            }.onFailure {
                // Fallback periodic WorkManager task below still ensures reconnection.
            }
            IrisKeepAliveWorker.schedule(context)
        }
    }
}
