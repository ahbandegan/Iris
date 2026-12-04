package ir.amirhesambandegan.sdk.network

import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.model.IrisConnectionState
import ir.amirhesambandegan.sdk.model.IrisNotification
import kotlinx.coroutines.flow.StateFlow

expect class IrisSocketManager() {
    val connectionState: StateFlow<IrisConnectionState>

    fun connect(
        socketUrl: String,
        token: String,
        config: IrisConfig,
        onPushReceived: (IrisNotification) -> Unit,
        onLog: (String) -> Unit,
        onAuthError: (String) -> Unit = {}
    )

    fun sendAck(messageId: String)

    fun disconnect()
}