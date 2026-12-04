package ir.amirhesambandegan.sdk.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences

internal expect fun sharedPreferencesDataStore(path: String): DataStore<Preferences>
