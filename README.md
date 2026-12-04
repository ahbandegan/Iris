[English](README.md) | [فارسی](README.fa.md)

# Iris — Self-Hosted Real-Time Push Notification Ecosystem

**Iris** is an open, self-hosted real-time push notification platform designed as an independent alternative to third-party cloud push services. It combines a NestJS + PostgreSQL backend engine with a Kotlin Multiplatform (Android & Desktop JVM) client SDK.

---

## Subprojects

| Module / Directory | Description | Documentation |
| --- | --- | --- |
| [`iris-server/`](iris-server/) | NestJS 12, Prisma ORM, PostgreSQL 16, and Socket.IO (`/iris`) push engine | [English](iris-server/README.md) · [فارسی](iris-server/README.fa.md) |
| [`iris-client/`](iris-client/) | Kotlin Multiplatform `:iris-sdk` (Android & Desktop JVM) + `:composeApp` | [English](iris-client/README.md) · [فارسی](iris-client/README.fa.md) |
| [`jitpack.yml`](jitpack.yml) | JitPack build configuration publishing `:iris-sdk` with OpenJDK 21 | — |

---

## End-to-End Architecture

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

### Key Capabilities

- **Persistent Device Identity & JWT Auth**: Devices register once (`POST /api/v1/devices/register`), store their UUID and JWT in DataStore Preferences, and automatically re-register if a token is invalidated.
- **At-Least-Once Delivery & Offline Queue**: Every recipient gets a `DeliveryLog` (`PENDING`, `SENT`, `DELIVERED`, `EXPIRED`). Offline devices receive queued non-expired notifications immediately upon reconnecting.
- **Topic & Targeted Messaging**: Admin APIs support single-user/device (`send`), batch (`multicast`), topic (`topic`), and global (`broadcast`) delivery.
- **Cross-Platform Client SDK (`:iris-sdk`)**: Shared business logic, Room KMP + `BundledSQLiteDriver`, Ktor REST client, Koin DI modules, Android background `remoteMessaging` foreground service + `WorkManager` + `BOOT_COMPLETED` receiver, and Desktop JVM `SystemTray` notifications.

---

## Quick Start

### 1. Start the Backend (`iris-server`)

```bash
cd iris-server
docker compose up -d
cp .env.example .env   # Update JWT_SECRET and ADMIN_API_KEY
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

Verify the server is running:

```bash
curl http://localhost:3000/api/v1/health
```

For production Linux server installation (`systemd` + `iris-ctl`), see [`iris-server/README.md`](iris-server/README.md).

### 2. Build & Test the Client SDK (`iris-client`)

On Windows PowerShell:

```powershell
cd iris-client
.\gradlew.bat :iris-sdk:build
.\gradlew.bat :iris-sdk:publishToMavenLocal
```

On macOS / Linux:

```bash
cd iris-client
./gradlew :iris-sdk:build
./gradlew :iris-sdk:publishToMavenLocal
```

See [`iris-client/README.md`](iris-client/README.md) for Android and Desktop integration instructions using Koin and `IrisClient`.

---

## License

See [`iris-server/LICENSE`](iris-server/LICENSE) (MIT).
