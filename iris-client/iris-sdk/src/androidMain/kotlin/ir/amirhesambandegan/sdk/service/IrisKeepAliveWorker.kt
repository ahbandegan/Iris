package ir.amirhesambandegan.sdk.service

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import ir.amirhesambandegan.sdk.model.IrisConnectionState
import java.util.concurrent.TimeUnit

class IrisKeepAliveWorker(
    private val appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val client = IrisAndroidRuntime.resolveClientOrNull(appContext) ?: return Result.success()

        if (client.connectionState.value != IrisConnectionState.CONNECTED) {
            val intent = Intent(appContext, IrisPushService::class.java)
            val startedService = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appContext.startForegroundService(intent)
                } else {
                    appContext.startService(intent)
                }
            }.isSuccess

            if (!startedService) {
                // On Android 12+, periodic background WorkManager tasks may lack FGS exemptions.
                // Reconnect directly inside the worker so pending offline messages still flush.
                client.initializeSuspend(startBackgroundService = false)
            }
        }
        return Result.success()
    }

    companion object {
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<IrisKeepAliveWorker>(15, TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                "iris_keep_alive_work",
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }
    }
}
