[English](README.md) | [فارسی](README.fa.md) · [ریشه پروژه](../README.fa.md) · [سرور (`iris-server`)](../iris-server/README.fa.md)

<div dir="rtl">

# کلاینت آیریس (`iris-client`)

مخزن کلاینت Kotlin Multiplatform برای موتور پوش‌نوتیفیکیشن **آیریس (Iris)** با پشتیبانی از **اندروید (Android)** و **دسکتاپ (Desktop JVM)**.

---

## ماژول‌ها

- **`:iris-sdk`** (`ir.amirhesambandegan:iris-sdk:1.0.0`): کتابخانه KMP شامل ثبت خودکار دستگاه، ارتباط بلادرنگ با Socket.IO (`/iris`)، ذخیره‌سازی محلی و جلوگیری از تکرار پیام با Room KMP و `BundledSQLiteDriver`، ذخیره تنظیمات با DataStore، ماژول‌های آماده Koin، سرویس پس‌زمینه اندروید و اعلان‌های دسکتاپ.
- **`:composeApp`**: ماژول اپلیکیشن Compose Multiplatform (اندروید و دسکتاپ JVM) که از `:iris-sdk` استفاده می‌کند.

---

## پشته فناوری

- **زبان و بیلد**: Kotlin `2.5.0`، Gradle `9.8.0`، AGP `9.3.3`، KSP `2.3.15` (هدف `JVM 17`)
- **شبکه**: Ktor Client `3.6.2` (موتور OkHttp) و `io.socket:socket.io-client:2.1.2` (با حذف `org.json` در اندروید)
- **ذخیره‌سازی محلی**: Room KMP `2.8.5` (`@ConstructedBy` و تولید اسکیما)، SQLite Bundled `2.7.1`، DataStore Preferences Core `1.3.0`
- **همزمانی و سریال‌سازی**: `kotlinx-coroutines` `1.11.0`، `kotlinx-serialization-json` `1.13.0`، `kotlinx-datetime` `0.8.0`
- **تزریق وابستگی و پس‌زمینه اندروید**: Koin `4.2.2`، WorkManager `2.12.0`، AndroidX Core KTX `1.19.1`

---

## ساختار `:iris-sdk`

</div>

```text
iris-sdk/src/
├── commonMain/
│   └── ir/amirhesambandegan/sdk/
│       ├── IrisClient.kt                  # نقطه ورود اصلی SDK، قفل راه‌اندازی، حذف تکرار و ارسال ack
│       ├── data/
│       │   ├── IrisPreferences.kt         # ذخیره UUID، توکن JWT و IrisConfig در DataStore
│       │   └── local/
│       │       ├── IrisDatabase.kt        # دیتابیس Room با @ConstructedBy و IrisDatabaseConstructor
│       │       ├── NotificationDao.kt     # کوئری‌ها (exists، insert، observeAll، markAsRead، clearAll)
│       │       └── NotificationEntity.kt
│       ├── di/IrisKoinModule.kt           # ماژول مشترک irisCoreModule(config)
│       ├── model/
│       │   ├── IrisConfig.kt              # تنظیمات آدرس سرور، namespace، اتصال مجدد و لاگ
│       │   └── IrisModels.kt              # مدل IrisNotification (پشتیبانی از ISO-8601/epoch و JsonObject)
│       ├── network/
│       │   ├── IrisRestApi.kt             # کلاینت Ktor (/devices/register و /topics/subscribe و /topics/unsubscribe)
│       │   └── IrisSocketManager.kt       # کلاس expect مدیریت Socket.IO
│       └── platform/PlatformBridge.kt     # کلاس expect پل ارتباطی پلتفرم‌ها
├── jvmCommonMain/
│   └── ir/amirhesambandegan/sdk/
│       ├── data/SharedPreferencesStore.jvm.kt  # نگهداری تک‌نمونه (Singleton) فایل DataStore در فرآیند
│       └── network/JvmSocketEngine.kt          # موتور مشترک Socket.IO برای اندروید و دسکتاپ
├── androidMain/
│   ├── AndroidManifest.xml                # مجوزها، IrisPushService (remoteMessaging) و IrisBootReceiver
│   └── ir/amirhesambandegan/sdk/
│       ├── di/IrisAndroidModule.kt        # ماژول irisAndroidModule(context, config)
│       ├── platform/PlatformBridge.android.kt
│       └── service/
│           ├── IrisAndroidRuntime.kt      # بازیابی ایمن IrisClient از Koin یا تنظیمات ذخیره‌شده
│           ├── IrisPushService.kt         # Foreground Service با START_STICKY و remoteMessaging
│           ├── IrisKeepAliveWorker.kt     # بررسی دوره‌ای ۱۵ دقیقه‌ای با WorkManager
│           └── IrisBootReceiver.kt        # راه‌اندازی مجدد سرویس پس از BOOT_COMPLETED
└── desktopMain/
    └── ir/amirhesambandegan/sdk/
        ├── di/IrisDesktopModule.kt        # ماژول irisDesktopModule(config, appVersion)
        └── platform/PlatformBridge.desktop.kt  # اعلان‌های SystemTray و مسیر ~/.iris-sdk
```

<div dir="rtl">

---

## راهنمای استفاده

### ۱. پیکربندی `IrisConfig`

</div>

```kotlin
val irisConfig = IrisConfig(
    baseUrl = "https://push.yourdomain.com", // در شبیه‌ساز اندروید: "http://10.0.2.2:3000"
    socketNamespace = "/iris",
    userId = "user_101",
    autoReconnect = true,
    reconnectDelayMs = 2_000L,
    maxReconnectDelayMs = 30_000L,
    enableDebugLogs = true
)
```

<div dir="rtl">

### ۲. راه‌اندازی در اندروید

۱. مقداردهی Koin را در **`Application.onCreate()`** انجام دهید تا در زمان اجرای سرویس پس‌زمینه (`IrisPushService`) یا `WorkManager` (`IrisKeepAliveWorker`) وابستگی‌ها آماده باشند:

</div>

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

<div dir="rtl">

۲. در اندروید ۱۳ به بالا (API 33+)، پیش از نمایش اعلان‌ها مجوز زمان اجرا `Manifest.permission.POST_NOTIFICATIONS` را از کاربر دریافت کنید.
۳. متد `irisClient.initialize()` را از Activity یا ViewModel فراخوانی کنید (فراخوانی مجدد آن کاملاً ایمن است و اتصال تکراری ایجاد نمی‌کند).

### ۳. راه‌اندازی در دسکتاپ JVM

</div>

```kotlin
fun main() {
    val koin = startKoin {
        modules(irisDesktopModule(config = irisConfig, appVersion = "1.0.0"))
    }.koin

    val irisClient = koin.get<IrisClient>()
    irisClient.initialize()
}
```

<div dir="rtl">

### ۴. دریافت اعلان‌ها، وضعیت اتصال و مدیریت تاپیک‌ها

</div>

```kotlin
// پایش وضعیت اتصال سوکت
irisClient.connectionState.collect { state -> /* DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, ERROR */ }

// دریافت بلادرنگ اعلان‌های ورودی
irisClient.incomingNotifications.collect { notification ->
    val orderId = notification.payloadString("orderId")
}

// مشاهده تاریخچه اعلان‌های ذخیره‌شده در Room
irisClient.savedNotifications.collect { items -> /* List<NotificationEntity> */ }

// عضویت و لغو عضویت در تاپیک‌ها
irisClient.subscribe(listOf("breaking-news", "order-updates"))
irisClient.unsubscribe(listOf("breaking-news"))
```

<div dir="rtl">

---

## بیلد، تست و انتشار

از داخل پوشه `iris-client/` (در ویندوز با `.\gradlew.bat` و در لینوکس/مک با `./gradlew`):

</div>

```powershell
# کامپایل، اجرای KSP، اجرای تست‌های commonTest، بررسی Android Lint و ساخت AAR/JAR
.\gradlew.bat :iris-sdk:build

# اجرای تست‌های واحد
.\gradlew.bat :iris-sdk:testDebugUnitTest :iris-sdk:desktopTest

# انتشار :iris-sdk در مخزن محلی Maven (استفاده در JitPack)
.\gradlew.bat :iris-sdk:publishToMavenLocal

# کامپایل تارگت‌های :composeApp
.\gradlew.bat :composeApp:compileDebugKotlinAndroid :composeApp:compileKotlinDesktop
```

<div dir="rtl">

### تنظیم مسیر Android SDK (`local.properties`)

مطمئن شوید فایل `iris-client/local.properties` مسیر صحیح Android SDK سیستم شما را دارد:

</div>

```properties
sdk.dir=C:\\Users\\<USER>\\AppData\\Local\\Android\\Sdk
```

<div dir="rtl">

---

## نکات فنی

- اسکیماهای دیتابیس Room در مسیر `iris-sdk/schemas/` تولید می‌شوند (در `.gitignore` نادیده گرفته شده است مگر اینکه بخواهید برای Migrationها نسخه‌بندی کنید).
- فلگ‌های سازگاری قدیمی AGP 9 (`android.builtInKotlin=false` و `android.newDsl=false`) فعلاً در `gradle.properties` فعال هستند تا زمانی که `:composeApp` اپلیکیشن اندروید خود را برای آمادگی با AGP 10 به ماژول جداگانه منتقل کند.

</div>
