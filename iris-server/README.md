[English](README.md) | [فارسی](README.fa.md) · [Root Project](../README.md) · [Client (`iris-client`)](../iris-client/README.md)

# Iris (`iris-server`)

Self-hosted real-time push notification backend engine built with **NestJS**, **TypeScript**, **Prisma ORM (PostgreSQL)**, **Socket.IO**, and **JWT**.

Iris provides persistent device registration, topic-based subscriptions, targeted/multicast/topic/broadcast delivery, offline message queueing with TTL expiration, and at-least-once acknowledgment tracking.

---

## Features

- **Real-time WebSocket Delivery (`/iris`)**: Built on Socket.IO (`pingInterval: 25000`, `pingTimeout: 20000`, CORS enabled) with JWT handshake authentication.
- **At-Least-Once Semantics**: Tracks every recipient with `DeliveryLog` states (`PENDING`, `SENT`, `DELIVERED`, `EXPIRED`) and handles client `ack` acknowledgments.
- **Offline Queue Flush & TTL**: Undelivered notifications queued while a device is offline are automatically flushed on reconnect, while expired messages are marked `EXPIRED`.
- **Dual Security Guards**:
  - `AdminApiKeyGuard` (`x-api-key`) for administrative & notification-sending endpoints.
  - `DeviceJwtGuard` (`Authorization: Bearer <token>`) for device-scoped endpoints and Socket.IO connections.
- **Modular NestJS Architecture**: `PrismaModule`, `AuthModule`, `GatewayModule`, `DevicesModule`, `TopicsModule`, `NotificationsModule`, and `HealthModule`.

---

## Tech Stack

- **Framework**: NestJS 12 (TypeScript strict mode)
- **Real-time**: `@nestjs/platform-socket.io` + `socket.io`
- **Database**: PostgreSQL 16 + Prisma ORM (`prisma`, `@prisma/client`, `@prisma/adapter-pg`)
- **Validation & Security**: `class-validator`, `class-transformer`, `@nestjs/config`, `@nestjs/jwt`

---

## Quick Start

### Option A: Automated Linux Server Installer (`install.sh`)

On Ubuntu, Debian, RHEL, Rocky, AlmaLinux, or Fedora servers, use the included lifecycle script (`install`, `update`, `status`, `uninstall`):

```bash
chmod +x install.sh
sudo ./install.sh            # Interactive menu
# Or run commands directly:
sudo ./install.sh install    # Install Node.js, Docker PostgreSQL 16, Prisma & systemd service
sudo ./install.sh status     # Check systemd, PostgreSQL, live /api/v1/health & logs
sudo ./install.sh update     # Pull/sync updates, rebuild, migrate DB & restart
sudo ./install.sh uninstall  # Remove service (optionally keep or purge DB volume)
```

After installation, `iris-ctl` is available globally (`sudo iris-ctl status`).

### Option B: Manual / Local Development Setup

#### 1. Start PostgreSQL 16 with Docker

```bash
docker compose up -d
```

#### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Update `JWT_SECRET` and `ADMIN_API_KEY` in `.env` before deploying to production.

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP/WebSocket listening port | `3000` |
| `NODE_ENV` | Runtime environment | `development` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:password@localhost:5432/iris_db?schema=public` |
| `JWT_SECRET` | Secret key used to sign device JWTs | — |
| `JWT_EXPIRES_IN` | Device JWT lifetime | `365d` |
| `ADMIN_API_KEY` | Admin API key checked via `x-api-key` | — |
| `CORS_ORIGIN` | Allowed CORS origin(s) | `*` |
| `DEFAULT_MESSAGE_TTL_SEC` | Default notification TTL in seconds | `86400` |

#### 3. Install, Generate Prisma Client, Push Schema & Run

```bash
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

For production:

```bash
npm run build
npm run start:prod
```

---

## REST API (`/api/v1`)

### Health
- `GET /api/v1/health` *(Public)* — Checks PostgreSQL connectivity and active Socket.IO connected clients.

### Devices
- `POST /api/v1/devices/register` *(Public)* — Upserts a device by `deviceUuid` and returns `{ device, accessToken }`.
- `PATCH /api/v1/devices/me` *(Device JWT)* — Updates `appVersion`, `deviceModel`, or `userId`.
- `GET /api/v1/devices` *(Admin API Key)* — Paginated list of devices (`page`, `limit`, `isOnline`, `userId`, `platform`).
- `GET /api/v1/devices/:id` *(Admin API Key)* — Device details, subscribed topics, and recent delivery logs.
- `DELETE /api/v1/devices/:id` *(Admin API Key)* — Disconnects active socket(s) and deletes the device.

### Topics
- `POST /api/v1/topics/subscribe` *(Device JWT)* — Subscribes the device to `{ topics: string[] }` and joins `topic:<name>` rooms.
- `POST /api/v1/topics/unsubscribe` *(Device JWT)* — Unsubscribes from `{ topics: string[] }` and leaves rooms.
- `GET /api/v1/topics` *(Admin API Key)* — Lists all topics with subscriber counts.

### Notifications
- `POST /api/v1/notifications/send` *(Admin API Key)* — Sends to a `deviceId` and/or `userId`.
- `POST /api/v1/notifications/multicast` *(Admin API Key)* — Sends to `deviceIds: string[]`.
- `POST /api/v1/notifications/topic` *(Admin API Key)* — Sends to all subscribers of `topic`.
- `POST /api/v1/notifications/broadcast` *(Admin API Key)* — Sends to all registered devices.
- `GET /api/v1/notifications/:id/status` *(Admin API Key)* — Aggregated counts of `PENDING`, `SENT`, `DELIVERED`, and `EXPIRED`.

---

## Usage Examples (`curl`)

### 1. Register a Device

```bash
curl -X POST http://localhost:3000/api/v1/devices/register \
  -H "Content-Type: application/json" \
  -d '{
    "deviceUuid": "pixel-9-pro-001",
    "userId": "user_101",
    "platform": "ANDROID",
    "appVersion": "1.0.0",
    "deviceModel": "Pixel 9 Pro"
  }'
```

### 2. Subscribe Device to Topics

```bash
curl -X POST http://localhost:3000/api/v1/topics/subscribe \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <DEVICE_ACCESS_TOKEN>" \
  -d '{
    "topics": ["breaking-news", "order-updates"]
  }'
```

### 3. Send a Notification to a Device or User

```bash
curl -X POST http://localhost:3000/api/v1/notifications/send \
  -H "Content-Type: application/json" \
  -H "x-api-key: iris_admin_master_key_12345" \
  -d '{
    "userId": "user_101",
    "title": "Order Confirmed",
    "body": "Your package #4921 is on its way!",
    "payload": { "orderId": "4921", "screen": "orders" },
    "priority": "HIGH",
    "ttlSeconds": 3600
  }'
```

### 4. Check Notification Delivery Status

```bash
curl http://localhost:3000/api/v1/notifications/<NOTIFICATION_ID>/status \
  -H "x-api-key: iris_admin_master_key_12345"
```

### 5. Health Check

```bash
curl http://localhost:3000/api/v1/health
```

---

## Socket.IO Client Protocol (`/iris`)

Connect to `/iris` passing the device JWT via `auth.token` (or `query.token`):

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/iris', {
  auth: { token: '<DEVICE_ACCESS_TOKEN>' },
});

socket.on('push', (message) => {
  console.log('Received push:', message);
  // Acknowledge delivery so the server marks DeliveryLog as DELIVERED
  socket.emit('ack', { messageId: message.messageId }, (res) => {
    console.log('Ack response:', res);
  });
});
```

#### `push` Event Payload

```json
{
  "messageId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "notificationId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "title": "Order Confirmed",
  "body": "Your package #4921 is on its way!",
  "payload": { "orderId": "4921", "screen": "orders" },
  "priority": "HIGH",
  "timestamp": "2026-12-04T15:00:00.000Z"
}
```

#### `ack` Callback Response

```json
{ "acknowledged": true, "messageId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }
```

---

## Scripts & Verification

```bash
npm run lint       # Type-aware oxlint check
npm run build      # Compile TypeScript (nest build)
npm test           # Run unit tests
npm run test:e2e   # Run end-to-end tests
```

---

## License

[MIT](LICENSE)
