package ir.amirhesambandegan.sdk.model

data class IrisConfig(
    val baseUrl: String,
    val socketNamespace: String = "/iris",
    val userId: String? = null,
    val autoReconnect: Boolean = true,
    val reconnectDelayMs: Long = 2_000L,
    val maxReconnectDelayMs: Long = 30_000L,
    val enableDebugLogs: Boolean = false
) {
    init {
        require(baseUrl.isNotBlank()) { "IrisConfig: baseUrl cannot be blank." }
        require(reconnectDelayMs > 0) { "IrisConfig: reconnectDelayMs must be positive." }
        require(maxReconnectDelayMs >= reconnectDelayMs) {
            "IrisConfig: maxReconnectDelayMs must be >= reconnectDelayMs."
        }
    }

    val cleanBaseUrl: String get() = baseUrl.trim().trimEnd('/')
    val normalizedNamespace: String
        get() = socketNamespace.trim().let { ns ->
            if (ns.isEmpty()) "/iris" else if (ns.startsWith("/")) ns else "/$ns"
        }
    val restApiUrl: String get() = "$cleanBaseUrl/api/v1"
    val socketUrl: String get() = "$cleanBaseUrl$normalizedNamespace"
}