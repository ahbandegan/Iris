[English](README.md) | [فارسی](README.fa.md) · [Root Project](../README.md) · [Server (`iris-server`)](../iris-server/README.md)

# Iris Client (`iris-client`)

Kotlin Multiplatform client workspace for the **Iris** real-time push notification engine, targeting **Android** and **Desktop JVM**.

---

## Modules

- **`:iris-sdk`** (`ir.amirhesambandegan:iris-sdk:1.0.0`): Reusable Kotlin Multiplatform SDK providing device registration, Socket.IO real-time messaging (`/iris`), offline deduplication and local storage via Room KMP + `BundledSQLiteDriver`, DataStore preferences, Koin DI helpers, and platform notification/background services.
- **`:composeApp`**: Compose Multiplatform application module (Android + Desktop JVM) consuming `:iris-sdk`.

---

## Tech Stack

- **Language & Build**: Kotlin `2.5.0`, Gradle `9.8.0`, AGP `9.3.3`, KSP `2.3.15` (JVM target `17`)
- **Networking**: Ktor Client `3.6.2` (OkHttp engine) + `io.socket:socket.io-client:2.1.2` (`org.json` excluded on Android)
- **Persistence**: Room KMP `2.8.5` (`@ConstructedBy` + exported schemas), SQLite Bundled `2.7.1`, DataStore Preferences Core `1.3.0`
- **Concurrency & Serialization**: `kotlinx-coroutines` `1.11.0`, `kotlinx-serialization-json` `1.13.0`, `kotlinx-datetime` `0.8.0`
- **DI & Android Background**: Koin `4.2.2`, AndroidX WorkManager `2.12.0`, AndroidX Core KTX `1.19.1`

---

## `:iris-sdk` Architecture

```text
iris-sdk/src/
├── commonMain/
│   └── ir/amirhesambandegan/sdk/
│       ├── IrisClient.kt                  # Public SDK entry point, init mutex, deduplication & ack flow
│       ├── data/
│       │   ├── IrisPreferences.kt         # Process-safe DataStore persistence (UUID, JWT, saved IrisConfig)
│       │   └── local/
│       │       ├── IrisDatabase.kt        # Room DB (@ConstructedBy + IrisDatabaseConstructor)
│       │       ├── NotificationDao.kt     # Queries (exists, insert, observeAll, markAsRead, clearAll)
│       │       └── NotificationEntity.kt
│       ├── di/IrisKoinModule.kt           # irisCoreModule(config)
│       ├── model/
│       │   ├── IrisConfig.kt              # Base URL, namespace, reconnect & logging config
│       │   └── IrisModels.kt              # IrisNotification (ISO-8601/epoch timestamp + JsonObject payload)
│       ├── network/
│       │   ├── IrisRestApi.kt             # Ktor client (/devices/register, /topics/subscribe, /topics/unsubscribe)
│       │   └── IrisSocketManager.kt       # expect Socket.IO manager
│       └── platform/PlatformBridge.kt     # expect platform bridge
├── jvmCommonMain/
│   └── ir/amirhesambandegan/sdk/
│       ├── data/SharedPreferencesStore.jvm.kt  # Process-wide singleton DataStore registry
│       └── network/JvmSocketEngine.kt          # Shared Socket.IO client for Android & Desktop
├── androidMain/
│   ├── AndroidManifest.xml                # Permissions, IrisPushService (remoteMessaging), IrisBootReceiver
│   └── ir/amirhesambandegan/sdk/
│       ├── di/IrisAndroidModule.kt        # irisAndroidModule(context, config)
│       ├── platform/PlatformBridge.android.kt
│       └── service/
│           ├── IrisAndroidRuntime.kt      # Koin-first + persisted-config fallback resolver
│           ├── IrisPushService.kt         # Foreground service (START_STICKY, remoteMessaging)
│           ├── IrisKeepAliveWorker.kt     # Periodic 15-min WorkManager check with background fallback
│           └── IrisBootReceiver.kt        # BOOT_COMPLETED service & worker scheduler
└── desktopMain/
    └── ir/amirhesambandegan/sdk/
        ├── di/IrisDesktopModule.kt        # irisDesktopModule(config, appVersion)
        └── platform/PlatformBridge.desktop.kt  # SystemTray notifications & ~/.iris-sdk storage
```

---

## Integration Guide

### 1. Configure `IrisConfig`

```kotlin
val irisConfig = IrisConfig(
    baseUrl = "https://push.yourdomain.com", // or "http://10.0.2.2:3000" on Android Emulator
    socketNamespace = "/iris",
    userId = "user_101",
    autoReconnect = true,
    reconnectDelayMs = 2_000L,
    maxReconnectDelayMs = 30_000L,
    enableDebugLogs = true
)
```

### 2. Android Setup

1. Initialize Koin inside your **`Application.onCreate()`** so background services (`IrisPushService`) and `WorkManager` workers (`IrisKeepAliveWorker`) always have access to the dependency graph:

```kotlin
class IrisApp : Application() {
    override fun onCreate() {
        super.onCreate()
        startKoin {
            modules(irisAndroidModule(this@IrisApp, irisConfig))
        }
    }
}
```

2. Request `Manifest.permission.POST_NOTIFICATIONS` at runtime on Android 13+ (API 33+) in your Activity before displaying push notifications.
3. Call `irisClient.initialize()` from your Activity/ViewModel (re-calling `initialize()` is thread-safe and idempotent).

### 3. Desktop JVM Setup

```kotlin
fun main() {
    val koin = startKoin {
        modules(irisDesktopModule(config = irisConfig, appVersion = "1.0.0"))
    }.koin

    val irisClient = koin.get<IrisClient>()
    irisClient.initialize()
}
```

### 4. Observing Notifications, Connection State, and Topics

```kotlin
// Collect connection state
irisClient.connectionState.collect { state -> /* DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, ERROR */ }

// Collect real-time foreground/background pushes
irisClient.incomingNotifications.collect { notification ->
    val orderId = notification.payloadString("orderId")
}

// Observe locally cached notification history from Room
irisClient.savedNotifications.collect { items -> /* List<NotificationEntity> */ }

// Subscribe / unsubscribe to topics
irisClient.subscribe(listOf("breaking-news", "order-updates"))
irisClient.unsubscribe(listOf("breaking-news"))
```

---

## Build, Test & Publish

From `iris-client/` (use `./gradlew` on Linux/macOS or `.\gradlew.bat` on Windows):

```powershell
# Compile, run KSP, execute commonTest on Android & Desktop, run Android Lint & package AAR/JAR
.\gradlew.bat :iris-sdk:build

# Run tests only
.\gradlew.bat :iris-sdk:testDebugUnitTest :iris-sdk:desktopTest

# Publish :iris-sdk to ~/.m2 (used by JitPack in ../jitpack.yml)
.\gradlew.bat :iris-sdk:publishToMavenLocal

# Compile :composeApp targets
.\gradlew.bat :composeApp:compileDebugKotlinAndroid :composeApp:compileKotlinDesktop
```

### Android SDK Path (`local.properties`)

Ensure `iris-client/local.properties` points to your local Android SDK (not committed to git):

```properties
sdk.dir=C:\\Users\\<USER>\\AppData\\Local\\Android\\Sdk
```

---

## Notes & Compatibility

- Room schemas are exported to `iris-sdk/schemas/` (ignored by `.gitignore` unless you choose to version them for migrations).
- Legacy AGP 9 compatibility flags (`android.builtInKotlin=false`, `android.newDsl=false`) are currently enabled in `gradle.properties` until `:composeApp` splits its Android application plugin into a dedicated app module for AGP 10 readiness.
