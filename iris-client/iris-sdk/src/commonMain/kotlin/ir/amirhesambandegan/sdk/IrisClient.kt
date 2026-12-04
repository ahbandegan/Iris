package ir.amirhesambandegan.sdk

import ir.amirhesambandegan.sdk.data.IrisPreferences
import ir.amirhesambandegan.sdk.data.local.IrisDatabase
import ir.amirhesambandegan.sdk.data.local.NotificationEntity
import ir.amirhesambandegan.sdk.model.IrisConfig
import ir.amirhesambandegan.sdk.model.IrisConnectionState
import ir.amirhesambandegan.sdk.model.IrisNotification
import ir.amirhesambandegan.sdk.model.RegisterDeviceRequest
import ir.amirhesambandegan.sdk.network.IrisRestApi
import ir.amirhesambandegan.sdk.network.IrisSocketManager
import ir.amirhesambandegan.sdk.platform.PlatformBridge
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class IrisClient(
    private val config: IrisConfig,
    private val platform: PlatformBridge,
    private val preferences: IrisPreferences,
    private val database: IrisDatabase,
    private val restApi: IrisRestApi = IrisRestApi(),
    private val socketManager: IrisSocketManager = IrisSocketManager()
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val dao = database.notificationDao()
    private val initMutex = Mutex()
    private var reAuthAttempted = false

    val connectionState: StateFlow<IrisConnectionState> = socketManager.connectionState
    val savedNotifications: Flow<List<NotificationEntity>> = dao.observeAll()

    private val _incomingNotifications = MutableSharedFlow<IrisNotification>(extraBufferCapacity = 64)
    val incomingNotifications: SharedFlow<IrisNotification> = _incomingNotifications.asSharedFlow()

    private val _telemetryLogs = MutableSharedFlow<String>(extraBufferCapacity = 128)
    val telemetryLogs: SharedFlow<String> = _telemetryLogs.asSharedFlow()

    fun initialize(startBackgroundService: Boolean = true) {
        scope.launch {
            initializeSuspend(startBackgroundService)
        }
    }

    suspend fun initializeSuspend(startBackgroundService: Boolean = true) {
        initMutex.withLock {
            val state = socketManager.connectionState.value
            if (state == IrisConnectionState.CONNECTED || state == IrisConnectionState.CONNECTING) {
                if (startBackgroundService) {
                    platform.ensureBackgroundServiceRunning()
                }
                return@withLock
            }

            runCatching {
                log("Initializing Iris SDK...")
                preferences.saveConfig(config)
                val deviceUuid = preferences.getOrCreateDeviceUuid()
                var accessToken = preferences.getAccessToken()

                if (accessToken.isNullOrBlank()) {
                    accessToken = registerAndPersistCredentials(deviceUuid)
                }

                if (startBackgroundService) {
                    platform.ensureBackgroundServiceRunning()
                }
                connectRealtime(accessToken)
            }.onFailure { err ->
                log("Initialization error: ${err.message}")
            }
        }
    }

    private suspend fun registerAndPersistCredentials(deviceUuid: String): String {
        log("Registering device: $deviceUuid")
        val response = restApi.registerDevice(
            restApiUrl = config.restApiUrl,
            request = RegisterDeviceRequest(
                deviceUuid = deviceUuid,
                userId = config.userId,
                platform = platform.getPlatformName(),
                appVersion = platform.getAppVersion(),
                deviceModel = platform.getDeviceModel()
            )
        )
        preferences.saveCredentials(response.device.id, response.accessToken)
        log("Device registered. Server DeviceID: ${response.device.id}")
        return response.accessToken
    }

    private fun connectRealtime(token: String) {
        socketManager.connect(
            socketUrl = config.socketUrl,
            token = token,
            config = config,
            onPushReceived = { notification ->
                scope.launch {
                    log("PUSH received -> messageId=${notification.messageId}")
                    val alreadyProcessed = dao.exists(notification.messageId)

                    if (!alreadyProcessed) {
                        dao.insert(
                            NotificationEntity(
                                messageId = notification.messageId,
                                notificationId = notification.notificationId,
                                title = notification.title,
                                body = notification.body,
                                priority = notification.priority,
                                payloadJson = notification.payload?.toString(),
                                timestamp = notification.timestamp
                            )
                        )
                        platform.showSystemNotification(notification)
                        _incomingNotifications.emit(notification)
                    } else {
                        log("Duplicate PUSH ignored -> messageId=${notification.messageId}")
                    }

                    socketManager.sendAck(notification.messageId)
                    log("ACK sent -> messageId=${notification.messageId}")
                }
            },
            onLog = { msg -> scope.launch { log(msg) } },
            onAuthError = { reason ->
                scope.launch {
                    handleAuthError(reason)
                }
            }
        )
    }

    private suspend fun handleAuthError(reason: String) {
        initMutex.withLock {
            if (reAuthAttempted) {
                log("Authentication failed again after re-registration ($reason); stopping automatic retry.")
                socketManager.disconnect()
                return@withLock
            }
            reAuthAttempted = true
            log("Socket authentication rejected ($reason); clearing stale credentials and re-registering...")
            runCatching {
                preferences.clearCredentials()
                val deviceUuid = preferences.getOrCreateDeviceUuid()
                val freshToken = registerAndPersistCredentials(deviceUuid)
                connectRealtime(freshToken)
            }.onFailure { err ->
                log("Re-registration failed: ${err.message}")
            }
        }
    }

    suspend fun subscribe(topics: List<String>) {
        val cleanedTopics = topics.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleanedTopics.isEmpty()) return
        val token = preferences.getAccessToken()
            ?: throw IllegalStateException("Cannot subscribe before device registration completes.")
        runCatching {
            restApi.subscribeTopics(config.restApiUrl, token, cleanedTopics)
        }.onSuccess {
            log("Subscribed to topics: ${cleanedTopics.joinToString()}")
        }.onFailure { err ->
            log("Topic subscribe failed: ${err.message}")
            throw err
        }
    }

    suspend fun unsubscribe(topics: List<String>) {
        val cleanedTopics = topics.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (cleanedTopics.isEmpty()) return
        val token = preferences.getAccessToken()
            ?: throw IllegalStateException("Cannot unsubscribe before device registration completes.")
        runCatching {
            restApi.unsubscribeTopics(config.restApiUrl, token, cleanedTopics)
        }.onSuccess {
            log("Unsubscribed from topics: ${cleanedTopics.joinToString()}")
        }.onFailure { err ->
            log("Topic unsubscribe failed: ${err.message}")
            throw err
        }
    }

    suspend fun markAsRead(messageId: String) {
        dao.markAsRead(messageId)
    }

    suspend fun clearNotifications() {
        dao.clearAll()
    }

    suspend fun getRegisteredDeviceId(): String? = preferences.getDeviceId()

    fun shutdown() {
        socketManager.disconnect()
    }

    private suspend fun log(message: String) {
        if (config.enableDebugLogs) println("[IrisSDK] $message")
        _telemetryLogs.emit(message)
    }
}