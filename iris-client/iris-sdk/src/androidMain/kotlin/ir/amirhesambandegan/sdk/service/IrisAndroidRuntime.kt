package ir.amirhesambandegan.sdk.service

import android.content.Context
import ir.amirhesambandegan.sdk.IrisClient
import ir.amirhesambandegan.sdk.data.IrisPreferences
import ir.amirhesambandegan.sdk.network.IrisRestApi
import ir.amirhesambandegan.sdk.network.IrisSocketManager
import ir.amirhesambandegan.sdk.platform.PlatformBridge
import org.koin.core.context.GlobalContext

/**
 * Safely resolves [IrisClient] in background Android components (`Service`, `Worker`, `BroadcastReceiver`)
 * even if the OS restarts the process before UI/Koin initialization runs.
 */
internal object IrisAndroidRuntime {
    @Volatile
    private var fallbackClient: IrisClient? = null
    private val lock = Any()

    suspend fun resolveClientOrNull(context: Context): IrisClient? {
        GlobalContext.getOrNull()?.getOrNull<IrisClient>()?.let { return it }

        fallbackClient?.let { return it }

        val appContext = context.applicationContext
        val platform = PlatformBridge(appContext)
        val preferences = IrisPreferences(platform.getPreferencesPath())
        val savedConfig = preferences.getSavedConfig() ?: return null

        return synchronized(lock) {
            GlobalContext.getOrNull()?.getOrNull<IrisClient>()?.let { return@synchronized it }
            fallbackClient ?: IrisClient(
                config = savedConfig,
                platform = platform,
                preferences = preferences,
                database = platform.getDatabaseBuilder().build(),
                restApi = IrisRestApi(),
                socketManager = IrisSocketManager()
            ).also { fallbackClient = it }
        }
    }
}
