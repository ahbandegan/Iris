package ir.amirhesambandegan.sdk.di

import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.platform.PlatformBridge
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Convenience Koin module for Desktop JVM applications.
 */
fun irisDesktopModule(
    config: IrisConfig,
    appVersion: String = "1.0.0"
): List<Module> = listOf(
    module {
        single { PlatformBridge(appVersion = appVersion) }
    },
    irisCoreModule(config)
)
