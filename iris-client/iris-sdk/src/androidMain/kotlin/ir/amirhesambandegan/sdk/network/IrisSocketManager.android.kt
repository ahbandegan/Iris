package ir.amirhesambandegan.sdk.network

import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.model.IrisConnectionState
import ir.amirhesambandegan.sdk.model.IrisNotification
import kotlinx.coroutines.flow.StateFlow

actual class IrisSocketManager {
    private val engine = JvmSocketEngine()

    actual val connectionState: StateFlow<IrisConnectionState> = engine.connectionState

    actual fun connect(
        socketUrl: String,
        token: String,
        config: IrisConfig,
        onPushReceived: (IrisNotification) -> Unit,
        onLog: (String) -> Unit,
        onAuthError: (String) -> Unit
    ) {
        engine.connect(
            socketUrl = socketUrl,
            token = token,
            config = config,
            onPushReceived = onPushReceived,
            onLog = onLog,
            onAuthError = onAuthError
        )
    }

    actual fun sendAck(messageId: String) {
        engine.sendAck(messageId)
    }

    actual fun disconnect() {
        engine.disconnect()
    }
}
