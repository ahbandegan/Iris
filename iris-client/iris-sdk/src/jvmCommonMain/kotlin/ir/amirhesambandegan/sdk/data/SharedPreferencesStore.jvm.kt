package ir.amirhesambandegan.sdk.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import okio.Path.Companion.toPath
import java.io.File

private object DataStoreRegistry {
    private val lock = Any()
    private val instances = mutableMapOf<String, DataStore<Preferences>>()

    fun getOrCreate(path: String): DataStore<Preferences> {
        val canonicalKey = runCatching { File(path).canonicalPath }.getOrDefault(path)
        return synchronized(lock) {
            instances.getOrPut(canonicalKey) {
                PreferenceDataStoreFactory.createWithPath {
                    canonicalKey.toPath()
                }
            }
        }
    }
}

internal actual fun sharedPreferencesDataStore(path: String): DataStore<Preferences> =
    DataStoreRegistry.getOrCreate(path)
