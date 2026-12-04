[English](README.md) | [فارسی](README.fa.md) · [ریشه پروژه](../README.fa.md) · [کلاینت (`iris-client`)](../iris-client/README.fa.md)

# آیریس (`iris-server`)

موتور بک‌اند سلف‌هاست (Self-Hosted) ارسال پوش‌نوتیفیکیشن بلادرنگ با **NestJS**، **TypeScript**، **Prisma ORM (PostgreSQL)**، **Socket.IO** و **JWT**.

آیریس امکان ثبت ماندگار دستگاه‌ها، اشتراک موضوع‌محور (Topic)، ارسال هدفمند/گروهی/موضوعی/همگانی، صف پیام‌های آفلاین با زمان انقضا (TTL) و ردیابی تحویل حداقل‌یک‌بار (At-Least-Once Delivery) را فراهم می‌کند.

---

## ویژگی‌های کلیدی

- **ارسال بلادرنگ با Socket.IO (`/iris`)**: پیاده‌سازی‌شده روی namespace `/iris` با `pingInterval: 25000`، `pingTimeout: 20000`، پشتیبانی از CORS و احراز هویت JWT در لحظه Handshake.
- **تضمین تحویل حداقل‌یک‌بار (At-Least-Once)**: ثبت وضعیت هر پیام برای هر دستگاه در `DeliveryLog` (`PENDING`، `SENT`، `DELIVERED`، `EXPIRED`) و دریافت تاییدیه (`ack`) از کلاینت.
- **صف آفلاین و انقضای خودکار (TTL)**: پیام‌هایی که هنگام آفلاین بودن دستگاه ارسال می‌شوند در حالت `PENDING` ذخیره شده و بلافاصله پس از اتصال مجدد ارسال می‌شوند؛ پیام‌های منقضی‌شده نیز به `EXPIRED` تغییر وضعیت می‌دهند.
- **دو لایه گارد امنیتی**:
  - `AdminApiKeyGuard` (`x-api-key`) برای مسیرهای مدیریتی و ارسال نوتیفیکیشن.
  - `DeviceJwtGuard` (`Authorization: Bearer <token>`) برای مسیرهای اختصاصی دستگاه و احراز هویت سوکت.
- **معماری ماژولار NestJS**: شامل `PrismaModule`، `AuthModule`، `GatewayModule`، `DevicesModule`، `TopicsModule`، `NotificationsModule` و `HealthModule`.

---

## پشته فناوری (Tech Stack)

- **فریم‌ورک**: NestJS 12 با TypeScript Strict
- **ارتباط بلادرنگ**: `@nestjs/platform-socket.io` و `socket.io`
- **پایگاه داده**: PostgreSQL 16 و Prisma ORM (`prisma`، `@prisma/client`، `@prisma/adapter-pg`)
- **اعتبارسنجی و امنیت**: `class-validator`، `class-transformer`، `@nestjs/config`، `@nestjs/jwt`

---

## راه‌اندازی سریع

### روش اول: نصب خودکار روی سرور لینوکس (`install.sh`)

روی سرورهای Ubuntu، Debian، RHEL، Rocky، AlmaLinux یا Fedora می‌توانید از اسکریپت مدیریت سرور (`install`، `update`، `status`، `uninstall`) استفاده کنید:

```bash
chmod +x install.sh
sudo ./install.sh            # اجرای منوی تعاملی
# یا اجرای مستقیم دستورها:
sudo ./install.sh install    # نصب Node.js، PostgreSQL 16 در داکر، Prisma و سرویس systemd
sudo ./install.sh status     # بررسی وضعیت سرویس، دیتابیس، سلامت /api/v1/health و لاگ‌ها
sudo ./install.sh update     # دریافت آپدیت، بیلد مجدد، مایگریشن دیتابیس و ری‌استارت سرویس
sudo ./install.sh uninstall  # حذف سرویس (با امکان حفظ یا پاک‌سازی دیتابیس)
```

پس از نصب، دستور `iris-ctl` به‌صورت سراسری در دسترس خواهد بود (`sudo iris-ctl status`).

### روش دوم: راه‌اندازی دستی / محیط توسعه

#### ۱. اجرای PostgreSQL 16 با داکر

```bash
docker compose up -d
```

#### ۲. تنظیم متغیرهای محیطی

```bash
cp .env.example .env
```

پیش از استقرار در محیط عملیاتی (Production)، مقادیر `JWT_SECRET` و `ADMIN_API_KEY` را در فایل `.env` تغییر دهید.

| متغیر | توضیح | مقدار پیش‌فرض |
| --- | --- | --- |
| `PORT` | پورت اجرای سرور HTTP و WebSocket | `3000` |
| `NODE_ENV` | محیط اجرای برنامه | `development` |
| `DATABASE_URL` | رشته اتصال PostgreSQL | `postgresql://postgres:password@localhost:5432/iris_db?schema=public` |
| `JWT_SECRET` | کلید امضای توکن JWT دستگاه‌ها | — |
| `JWT_EXPIRES_IN` | مدت اعتبار توکن JWT دستگاه‌ها | `365d` |
| `ADMIN_API_KEY` | کلید ادمین که در هدر `x-api-key` بررسی می‌شود | — |
| `CORS_ORIGIN` | دامنه‌های مجاز برای CORS | `*` |
| `DEFAULT_MESSAGE_TTL_SEC` | زمان انقضای پیش‌فرض پیام‌ها (ثانیه) | `86400` |

#### ۳. نصب وابستگی‌ها، تولید کلاینت Prisma و اجرای سرور

```bash
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

برای اجرای نسخه Production:

```bash
npm run build
npm run start:prod
```

---

## مسیرهای REST API (`/api/v1`)

### سلامت سیستم (Health)
- `GET /api/v1/health` *(عمومی)* — بررسی اتصال دیتابیس و تعداد کلاینت‌های آنلاین Socket.IO.

### دستگاه‌ها (Devices)
- `POST /api/v1/devices/register` *(عمومی)* — ثبت یا به‌روزرسانی دستگاه بر اساس `deviceUuid` و بازگرداندن `{ device, accessToken }`.
- `PATCH /api/v1/devices/me` *(Device JWT)* — به‌روزرسانی `appVersion`، `deviceModel` یا `userId`.
- `GET /api/v1/devices` *(Admin API Key)* — دریافت لیست صفحه‌بندی‌شده دستگاه‌ها (`page`، `limit`، `isOnline`، `userId`، `platform`).
- `GET /api/v1/devices/:id` *(Admin API Key)* — جزئیات دستگاه، تاپیک‌های عضو و تاریخچه اخیر تحویل پیام‌ها.
- `DELETE /api/v1/devices/:id` *(Admin API Key)* — قطع اتصال سوکت فعال (در صورت آنلاین بودن) و حذف دستگاه.

### تاپیک‌ها (Topics)
- `POST /api/v1/topics/subscribe` *(Device JWT)* — عضویت دستگاه در آرایه‌ای از تاپیک‌ها (`{ topics: string[] }`) و پیوستن سوکت به اتاق‌های `topic:<name>`.
- `POST /api/v1/topics/unsubscribe` *(Device JWT)* — لغو عضویت از تاپیک‌ها و خروج از اتاق‌های سوکت.
- `GET /api/v1/topics` *(Admin API Key)* — فهرست تمام تاپیک‌ها همراه با تعداد مشترکین.

### نوتیفیکیشن‌ها (Notifications)
- `POST /api/v1/notifications/send` *(Admin API Key)* — ارسال به یک `deviceId` و/یا `userId`.
- `POST /api/v1/notifications/multicast` *(Admin API Key)* — ارسال گروهی به لیستی از `deviceIds`.
- `POST /api/v1/notifications/topic` *(Admin API Key)* — ارسال به تمام دستگاه‌های عضو یک `topic`.
- `POST /api/v1/notifications/broadcast` *(Admin API Key)* — ارسال همگانی به تمام دستگاه‌های ثبت‌شده.
- `GET /api/v1/notifications/:id/status` *(Admin API Key)* — گزارش تجمیعی تعداد وضعیت‌های `PENDING`، `SENT`، `DELIVERED` و `EXPIRED`.

---

## مثال‌های کاربردی با `curl`

### ۱. ثبت دستگاه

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

### ۲. عضویت دستگاه در تاپیک‌ها

```bash
curl -X POST http://localhost:3000/api/v1/topics/subscribe \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <DEVICE_ACCESS_TOKEN>" \
  -d '{
    "topics": ["breaking-news", "order-updates"]
  }'
```

### ۳. ارسال نوتیفیکیشن به دستگاه یا کاربر

```bash
curl -X POST http://localhost:3000/api/v1/notifications/send \
  -H "Content-Type: application/json" \
  -H "x-api-key: iris_admin_master_key_12345" \
  -d '{
    "userId": "user_101",
    "title": "تایید سفارش",
    "body": "بسته شماره 4921 ارسال شد!",
    "payload": { "orderId": "4921", "screen": "orders" },
    "priority": "HIGH",
    "ttlSeconds": 3600
  }'
```

### ۴. بررسی وضعیت تحویل نوتیفیکیشن

```bash
curl http://localhost:3000/api/v1/notifications/<NOTIFICATION_ID>/status \
  -H "x-api-key: iris_admin_master_key_12345"
```

### ۵. بررسی سلامت سرویس

```bash
curl http://localhost:3000/api/v1/health
```

---

## پروتکل کلاینت Socket.IO (`/iris`)

کلاینت برای اتصال به `/iris` باید توکن JWT دستگاه را در `auth.token` (یا `query.token`) ارسال کند:

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/iris', {
  auth: { token: '<DEVICE_ACCESS_TOKEN>' },
});

socket.on('push', (message) => {
  console.log('Received push:', message);
  // ارسال تاییدیه دریافت تا وضعیت DeliveryLog به DELIVERED تغییر کند
  socket.emit('ack', { messageId: message.messageId }, (res) => {
    console.log('Ack response:', res);
  });
});
```

#### ساختار Payload رویداد `push`

```json
{
  "messageId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "notificationId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  "title": "تایید سفارش",
  "body": "بسته شماره 4921 ارسال شد!",
  "payload": { "orderId": "4921", "screen": "orders" },
  "priority": "HIGH",
  "timestamp": "2026-12-04T15:00:00.000Z"
}
```

#### پاسخ رویداد `ack`

```json
{ "acknowledged": true, "messageId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }
```

---

## دستورات تست و بیلد

```bash
npm run lint       # بررسی کد با oxlint
npm run build      # کامپایل TypeScript (nest build)
npm test           # اجرای تست‌های واحد (Unit Tests)
npm run test:e2e   # اجرای تست‌های End-to-End
```

---

## مجوز انتشار

[MIT](LICENSE)
