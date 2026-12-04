package ir.amirhesambandegan.sdk.platform

import androidx.room.RoomDatabase
import ir.amirhesambandegan.sdk.data.local.IrisDatabase
import ir.amirhesambandegan.sdk.model.IrisNotification

expect class PlatformBridge {
    fun getDeviceModel(): String
    fun getPlatformName(): String
    fun getAppVersion(): String
    fun getPreferencesPath(): String
    fun getDatabaseBuilder(): RoomDatabase.Builder<IrisDatabase>
    fun showSystemNotification(notification: IrisNotification)
    fun ensureBackgroundServiceRunning()
}