package ir.amirhesambandegan.sdk.di

import ir.amirhesambandegan.sdk.IrisClient
import ir.amirhesambandegan.sdk.data.IrisPreferences
import ir.amirhesambandegan.sdk.data.local.IrisDatabase
import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.network.IrisRestApi
import ir.amirhesambandegan.sdk.network.IrisSocketManager
import ir.amirhesambandegan.sdk.platform.PlatformBridge
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Shared Koin module registering core Iris SDK singletons.
 * Requires a [PlatformBridge] binding provided by the host platform module.
 */
fun irisCoreModule(config: IrisConfig): Module = module {
    single { config }
    single { IrisPreferences(get<PlatformBridge>().getPreferencesPath()) }
    single<IrisDatabase> { get<PlatformBridge>().getDatabaseBuilder().build() }
    single { IrisRestApi() }
    single { IrisSocketManager() }
    single {
        IrisClient(
            config = get(),
            platform = get(),
            preferences = get(),
            database = get(),
            restApi = get(),
            socketManager = get()
        )
    }
}
