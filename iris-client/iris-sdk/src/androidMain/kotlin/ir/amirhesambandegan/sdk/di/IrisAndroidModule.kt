package ir.amirhesambandegan.sdk.di

import android.content.Context
import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.platform.PlatformBridge
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Convenience Koin module for Android applications.
 * Call inside `Application.onCreate()` so background services and workers always have DI ready.
 */
fun irisAndroidModule(
    context: Context,
    config: IrisConfig
): List<Module> = listOf(
    module {
        single { PlatformBridge(context.applicationContext) }
    },
    irisCoreModule(config)
)
