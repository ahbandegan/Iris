[English](README.md) | [فارسی](README.fa.md)

<div dir="rtl">

# آیریس (Iris) — اکوسیستم سلف‌هاست ارسال پوش‌نوتیفیکیشن بلادرنگ

**آیریس (Iris)** یک پلتفرم متن‌باز و سلف‌هاست (Self-Hosted) برای ارسال پوش‌نوتیفیکیشن بلادرنگ است که به‌عنوان جایگزینی مستقل برای سرویس‌های ابری شخص‌ثالث طراحی شده و از یک موتور بک‌اند NestJS + PostgreSQL و یک SDK کلاینت Kotlin Multiplatform (اندروید و دسکتاپ JVM) تشکیل شده است.

---

## بخش‌های پروژه

| ماژول / پوشه | توضیح | مستندات |
| --- | --- | --- |
| [`iris-server/`](iris-server/) | موتور سرور با NestJS 12، Prisma ORM، PostgreSQL 16 و Socket.IO (`/iris`) | [English](iris-server/README.md) · [فارسی](iris-server/README.fa.md) |
| [`iris-client/`](iris-client/) | کتابخانه KMP با نام `:iris-sdk` (اندروید و دسکتاپ JVM) + اپلیکیشن `:composeApp` | [English](iris-client/README.md) · [فارسی](iris-client/README.fa.md) |
| [`jitpack.yml`](jitpack.yml) | پیکربندی انتشار `:iris-sdk` در JitPack با OpenJDK 21 | — |

---

## معماری سرتاسری (End-to-End)

</div>

```mermaid
sequenceDiagram
    participant App as Client App (:composeApp / Host)
    participant SDK as :iris-sdk (Android / Desktop)
    participant REST as iris-server REST (/api/v1)
    participant WS as iris-server Socket.IO (/iris)
    participant DB as PostgreSQL (Prisma)

    App->>SDK: initialize()
    SDK->>REST: POST /devices/register (deviceUuid, platform, model)
    REST->>DB: Upsert Device
    REST-->>SDK: { device, accessToken (JWT) }
    SDK->>WS: Connect /iris (handshake auth.token = JWT)
    WS->>DB: Mark device online & flush PENDING DeliveryLogs
    WS-->>SDK: emit("push", PushMessagePayload)
    SDK->>SDK: Deduplicate & persist in local Room DB + show OS notification
    SDK-->>WS: emit("ack", { messageId })
    WS->>DB: Mark DeliveryLog as DELIVERED
```

<div dir="rtl">

### قابلیت‌های کلیدی

- **هویت ماندگار دستگاه و احراز هویت JWT**: دستگاه هنگام راه‌اندازی ثبت می‌شود (`POST /api/v1/devices/register`)، شناسه و توکن را در DataStore ذخیره می‌کند و در صورت نامعتبر شدن توکن به‌صورت خودکار ثبت مجدد انجام می‌دهد.
- **تضمین تحویل حداقل‌یک‌بار و صف آفلاین**: برای هر گیرنده یک رکورد `DeliveryLog` (`PENDING`، `SENT`، `DELIVERED`، `EXPIRED`) نگهداری می‌شود و پیام‌های منقضی‌نشده بلافاصله پس از اتصال مجدد ارسال می‌شوند.
- **ارسال هدفمند و موضوع‌محور (Topic)**: پشتیبانی از ارسال تکی (`send`)، گروهی (`multicast`)، موضوعی (`topic`) و همگانی (`broadcast`).
- **کلاینت چندسکویی (`:iris-sdk`)**: اشتراک منطق اصلی بین اندروید و دسکتاپ، پایگاه داده محلی Room KMP + `BundledSQLiteDriver`، کلاینت Ktor، ماژول‌های آماده Koin، سرویس پس‌زمینه اندروید (`remoteMessaging`) + `WorkManager` + `BOOT_COMPLETED` و اعلان‌های `SystemTray` در دسکتاپ.

---

## راه‌اندازی سریع

### ۱. اجرای بک‌اند (`iris-server`)

</div>

```bash
cd iris-server
docker compose up -d
cp .env.example .env   # مقادیر JWT_SECRET و ADMIN_API_KEY را ویرایش کنید
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

<div dir="rtl">

برای بررسی سلامت سرور:

</div>

```bash
curl http://localhost:3000/api/v1/health
```

<div dir="rtl">

برای نصب خودکار روی سرور لینوکس (`systemd` و `iris-ctl`)، مستندات [`iris-server/README.fa.md`](iris-server/README.fa.md) را مطالعه کنید.

### ۲. بیلد و تست کلاینت (`iris-client`)

در ویندوز (PowerShell):

</div>

```powershell
cd iris-client
.\gradlew.bat :iris-sdk:build
.\gradlew.bat :iris-sdk:publishToMavenLocal
```

<div dir="rtl">

در لینوکس / مک:

</div>

```bash
cd iris-client
./gradlew :iris-sdk:build
./gradlew :iris-sdk:publishToMavenLocal
```

<div dir="rtl">

برای راهنمای کامل اتصال در اندروید و دسکتاپ با Koin و `IrisClient`، فایل [`iris-client/README.fa.md`](iris-client/README.fa.md) را ببینید.

---

## مجوز انتشار

تحت مجوز [MIT](iris-server/LICENSE) منتشر شده است.

</div>
