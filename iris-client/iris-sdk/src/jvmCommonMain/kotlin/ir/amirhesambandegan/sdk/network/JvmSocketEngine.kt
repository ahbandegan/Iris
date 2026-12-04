package ir.amirhesambandegan.sdk.network

import io.socket.client.IO
import io.socket.client.Socket
import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.model.IrisConnectionState
import ir.amirhesambandegan.sdk.model.IrisNotification
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json
import org.json.JSONObject

/**
 * Shared JVM Socket.IO client engine used by both Android and Desktop `IrisSocketManager` actuals.
 */
internal class JvmSocketEngine {
    @Volatile
    private var socket: Socket? = null
    private val lock = Any()
    private val json = Json { ignoreUnknownKeys = true }

    private val _connectionState = MutableStateFlow(IrisConnectionState.DISCONNECTED)
    val connectionState: StateFlow<IrisConnectionState> = _connectionState.asStateFlow()

    fun connect(
        socketUrl: String,
        token: String,
        config: IrisConfig,
        onPushReceived: (IrisNotification) -> Unit,
        onLog: (String) -> Unit,
        onAuthError: (String) -> Unit
    ) {
        synchronized(lock) {
            disconnectLocked()
            _connectionState.value = IrisConnectionState.CONNECTING

            val options = IO.Options.builder()
                .setAuth(mapOf("token" to token))
                .setTransports(arrayOf("websocket"))
                .setReconnection(config.autoReconnect)
                .setReconnectionDelay(config.reconnectDelayMs)
                .setReconnectionDelayMax(config.maxReconnectDelayMs)
                .setForceNew(true)
                .setMultiplex(false)
                .build()

            val clientSocket = IO.socket(socketUrl, options)

            clientSocket.on(Socket.EVENT_CONNECT) {
                if (socket !== clientSocket) return@on
                _connectionState.value = IrisConnectionState.CONNECTED
                onLog("Socket connected to $socketUrl (id=${clientSocket.id()})")
            }

            clientSocket.on(Socket.EVENT_DISCONNECT) { args ->
                if (socket !== clientSocket) return@on
                val reason = args.firstOrNull()?.toString() ?: "unknown"
                val willReconnect = config.autoReconnect && reason != "io server disconnect"
                _connectionState.value = if (willReconnect) {
                    IrisConnectionState.RECONNECTING
                } else {
                    IrisConnectionState.DISCONNECTED
                }
                onLog("Socket disconnected: $reason")
            }

            clientSocket.on(Socket.EVENT_CONNECT_ERROR) { args ->
                if (socket !== clientSocket) return@on
                val error = args.firstOrNull()?.toString() ?: "unknown error"
                _connectionState.value = IrisConnectionState.ERROR
                onLog("Socket connection error: $error")
                if (isAuthRejection(error)) {
                    onAuthError(error)
                }
            }

            clientSocket.on("push") { args ->
                if (socket !== clientSocket) return@on
                val rawData = args.firstOrNull() ?: return@on
                runCatching {
                    val jsonString = when (rawData) {
                        is JSONObject -> rawData.toString()
                        is String -> rawData
                        else -> rawData.toString()
                    }
                    val notification = json.decodeFromString<IrisNotification>(jsonString)
                    onPushReceived(notification)
                }.onFailure { err ->
                    onLog("Failed to parse PUSH payload: ${err.message}")
                }
            }

            socket = clientSocket
            clientSocket.connect()
        }
    }

    fun sendAck(messageId: String) {
        val activeSocket = socket ?: return
        if (!activeSocket.connected()) return
        val ackPayload = JSONObject().apply {
            put("messageId", messageId)
        }
        activeSocket.emit("ack", ackPayload)
    }

    fun disconnect() {
        synchronized(lock) {
            disconnectLocked()
        }
    }

    private fun disconnectLocked() {
        socket?.let { existing ->
            existing.off()
            existing.disconnect()
        }
        socket = null
        _connectionState.value = IrisConnectionState.DISCONNECTED
    }

    private fun isAuthRejection(error: String): Boolean {
        val lower = error.lowercase()
        return "unauthorized" in lower ||
            "invalid or expired device token" in lower ||
            "device is not registered" in lower ||
            "malformed device token" in lower ||
            "missing authentication token" in lower
    }
}
