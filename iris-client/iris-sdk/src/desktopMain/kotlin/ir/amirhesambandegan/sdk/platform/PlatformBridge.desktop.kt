package ir.amirhesambandegan.sdk.platform

import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import ir.amirhesambandegan.sdk.data.local.IrisDatabase
import ir.amirhesambandegan.sdk.data.local.IrisDatabaseConstructor
import ir.amirhesambandegan.sdk.model.IrisNotification
import kotlinx.coroutines.Dispatchers
import java.awt.Color
import java.awt.RenderingHints
import java.awt.SystemTray
import java.awt.TrayIcon
import java.awt.image.BufferedImage
import java.io.File

actual class PlatformBridge(
    private val appVersion: String = "1.0.0"
) {
    private val appDir: File by lazy {
        File(System.getProperty("user.home"), ".iris-sdk").apply { mkdirs() }
    }

    @Volatile
    private var cachedTrayIcon: TrayIcon? = null

    actual fun getDeviceModel(): String {
        val osName = System.getProperty("os.name") ?: "Desktop"
        val osArch = System.getProperty("os.arch") ?: "x64"
        return "$osName ($osArch)"
    }

    actual fun getPlatformName(): String = "DESKTOP"

    actual fun getAppVersion(): String = appVersion

    actual fun getPreferencesPath(): String =
        File(appDir, "iris_prefs.preferences_pb").absolutePath

    actual fun getDatabaseBuilder(): RoomDatabase.Builder<IrisDatabase> {
        val dbFile = File(appDir, "iris_notifications.db")
        return Room.databaseBuilder<IrisDatabase>(
            name = dbFile.absolutePath,
            factory = IrisDatabaseConstructor::initialize
        )
            .setDriver(BundledSQLiteDriver())
            .setQueryCoroutineContext(Dispatchers.IO)
    }

    actual fun showSystemNotification(notification: IrisNotification) {
        if (!SystemTray.isSupported()) return

        val trayResult = runCatching {
            val tray = SystemTray.getSystemTray()
            val trayIcon = cachedTrayIcon ?: tray.trayIcons.firstOrNull() ?: run {
                val icon = TrayIcon(createTrayImage(), "Iris Push").apply {
                    isImageAutoSize = true
                }
                tray.add(icon)
                cachedTrayIcon = icon
                icon
            }

            val messageType = when (notification.priority) {
                "HIGH" -> TrayIcon.MessageType.WARNING
                else -> TrayIcon.MessageType.INFO
            }

            trayIcon.displayMessage(
                notification.title,
                notification.body,
                messageType
            )
        }
        trayResult.exceptionOrNull()?.let { /* Headless or tray unavailable */ }
    }

    actual fun ensureBackgroundServiceRunning() {
        // Desktop JVM keeps the Socket.IO connection alive while the host application is running.
    }

    private fun createTrayImage(): BufferedImage {
        val size = 16
        val image = BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB)
        val graphics = image.createGraphics()
        try {
            graphics.setRenderingHint(
                RenderingHints.KEY_ANTIALIASING,
                RenderingHints.VALUE_ANTIALIAS_ON
            )
            graphics.color = Color(0x4F, 0x46, 0xE5)
            graphics.fillOval(1, 1, size - 2, size - 2)
        } finally {
            graphics.dispose()
        }
        return image
    }
}
