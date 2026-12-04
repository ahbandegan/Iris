package ir.amirhesambandegan.sdk.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import ir.amirhesambandegan.sdk.model.IrisConfig
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlin.uuid.Uuid

class IrisPreferences(preferencesFilePath: String) {
    private val dataStore: DataStore<Preferences> =
        sharedPreferencesDataStore(preferencesFilePath)

    companion object {
        private val KEY_DEVICE_UUID = stringPreferencesKey("iris_device_uuid")
        private val KEY_DEVICE_ID = stringPreferencesKey("iris_device_id")
        private val KEY_ACCESS_TOKEN = stringPreferencesKey("iris_access_token")
        private val KEY_BASE_URL = stringPreferencesKey("iris_base_url")
        private val KEY_SOCKET_NAMESPACE = stringPreferencesKey("iris_socket_namespace")
        private val KEY_USER_ID = stringPreferencesKey("iris_user_id")
        private val KEY_AUTO_RECONNECT = booleanPreferencesKey("iris_auto_reconnect")
        private val KEY_RECONNECT_DELAY_MS = longPreferencesKey("iris_reconnect_delay_ms")
        private val KEY_MAX_RECONNECT_DELAY_MS = longPreferencesKey("iris_max_reconnect_delay_ms")
        private val KEY_ENABLE_DEBUG_LOGS = booleanPreferencesKey("iris_enable_debug_logs")
    }

    suspend fun getOrCreateDeviceUuid(): String {
        val existing = dataStore.data.map { it[KEY_DEVICE_UUID] }.first()
        if (!existing.isNullOrBlank()) return existing

        val generated = Uuid.random().toString()
        dataStore.edit { it[KEY_DEVICE_UUID] = generated }
        return generated
    }

    suspend fun saveCredentials(deviceId: String, accessToken: String) {
        dataStore.edit {
            it[KEY_DEVICE_ID] = deviceId
            it[KEY_ACCESS_TOKEN] = accessToken
        }
    }

    suspend fun clearCredentials() {
        dataStore.edit {
            it.remove(KEY_DEVICE_ID)
            it.remove(KEY_ACCESS_TOKEN)
        }
    }

    suspend fun saveConfig(config: IrisConfig) {
        dataStore.edit { prefs ->
            prefs[KEY_BASE_URL] = config.cleanBaseUrl
            prefs[KEY_SOCKET_NAMESPACE] = config.normalizedNamespace
            if (config.userId != null) {
                prefs[KEY_USER_ID] = config.userId
            } else {
                prefs.remove(KEY_USER_ID)
            }
            prefs[KEY_AUTO_RECONNECT] = config.autoReconnect
            prefs[KEY_RECONNECT_DELAY_MS] = config.reconnectDelayMs
            prefs[KEY_MAX_RECONNECT_DELAY_MS] = config.maxReconnectDelayMs
            prefs[KEY_ENABLE_DEBUG_LOGS] = config.enableDebugLogs
        }
    }

    suspend fun getSavedConfig(): IrisConfig? {
        val prefs = dataStore.data.first()
        val baseUrl = prefs[KEY_BASE_URL]?.takeIf { it.isNotBlank() } ?: return null
        return IrisConfig(
            baseUrl = baseUrl,
            socketNamespace = prefs[KEY_SOCKET_NAMESPACE] ?: "/iris",
            userId = prefs[KEY_USER_ID],
            autoReconnect = prefs[KEY_AUTO_RECONNECT] ?: true,
            reconnectDelayMs = prefs[KEY_RECONNECT_DELAY_MS] ?: 2_000L,
            maxReconnectDelayMs = prefs[KEY_MAX_RECONNECT_DELAY_MS] ?: 30_000L,
            enableDebugLogs = prefs[KEY_ENABLE_DEBUG_LOGS] ?: false
        )
    }

    suspend fun getAccessToken(): String? = dataStore.data.map { it[KEY_ACCESS_TOKEN] }.first()
    suspend fun getDeviceId(): String? = dataStore.data.map { it[KEY_DEVICE_ID] }.first()
}