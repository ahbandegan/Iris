import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeliveryStatus,
  NotificationPriority,
  type Prisma,
} from '@prisma/client';
import { IrisGateway } from '../gateway/iris.gateway';
import type { PushMessagePayload } from '../gateway/interfaces/push-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import type { BaseNotificationDto } from './dto/base-notification.dto';
import type { BroadcastNotificationDto } from './dto/broadcast-notification.dto';
import type { MulticastNotificationDto } from './dto/multicast-notification.dto';
import type { SendNotificationDto } from './dto/send-notification.dto';
import type { TopicNotificationDto } from './dto/topic-notification.dto';

export interface DispatchSummary {
  notificationId: string;
  targetedCount: number;
  sentCount: number;
  queuedCount: number;
  expiresAt: Date | null;
  createdAt: Date;
}

@Injectable()
export class NotificationsService {
  private static readonly DISPATCH_BATCH_SIZE = 100;

  constructor(
    private readonly prisma: PrismaService,
    private readonly irisGateway: IrisGateway,
    private readonly configService: ConfigService,
  ) {}

  async send(dto: SendNotificationDto): Promise<DispatchSummary> {
    if (!dto.deviceId && !dto.userId) {
      throw new BadRequestException(
        'Either deviceId or userId must be provided',
      );
    }

    const orFilters: Prisma.DeviceWhereInput[] = [];
    if (dto.deviceId) orFilters.push({ id: dto.deviceId });
    if (dto.userId) orFilters.push({ userId: dto.userId });

    const devices = await this.prisma.device.findMany({
      where: orFilters.length === 1 ? orFilters[0] : { OR: orFilters },
      select: { id: true },
    });

    if (devices.length === 0) {
      throw new NotFoundException(
        'No registered devices found for the specified target',
      );
    }

    return this.dispatchToTargets(
      dto,
      devices.map((device) => device.id),
    );
  }

  async multicast(
    dto: MulticastNotificationDto,
  ): Promise<DispatchSummary & { missingDeviceIds: string[] }> {
    const uniqueDeviceIds = [...new Set(dto.deviceIds)];

    const devices = await this.prisma.device.findMany({
      where: { id: { in: uniqueDeviceIds } },
      select: { id: true },
    });

    if (devices.length === 0) {
      throw new NotFoundException('None of the specified devices were found');
    }

    const foundSet = new Set(devices.map((device) => device.id));
    const missingDeviceIds = uniqueDeviceIds.filter((id) => !foundSet.has(id));

    const summary = await this.dispatchToTargets(
      dto,
      devices.map((device) => device.id),
    );

    return {
      ...summary,
      missingDeviceIds,
    };
  }

  async sendToTopic(
    dto: TopicNotificationDto,
  ): Promise<DispatchSummary & { topic: string }> {
    const topicRecord = await this.prisma.topic.findUnique({
      where: { name: dto.topic },
      include: {
        devices: {
          select: { deviceId: true },
        },
      },
    });

    if (!topicRecord) {
      throw new NotFoundException(`Topic "${dto.topic}" not found`);
    }

    const targetDeviceIds = topicRecord.devices.map((entry) => entry.deviceId);
    const summary = await this.dispatchToTargets(dto, targetDeviceIds);

    return {
      ...summary,
      topic: topicRecord.name,
    };
  }

  async broadcast(dto: BroadcastNotificationDto): Promise<DispatchSummary> {
    const devices = await this.prisma.device.findMany({
      select: { id: true },
    });

    return this.dispatchToTargets(
      dto,
      devices.map((device) => device.id),
    );
  }

  async getStatus(notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notification) {
      throw new NotFoundException(`Notification ${notificationId} not found`);
    }

    // Lazily expire un-delivered pending logs once the notification TTL has elapsed.
    if (notification.expiresAt && notification.expiresAt <= new Date()) {
      await this.prisma.deliveryLog.updateMany({
        where: {
          notificationId,
          status: DeliveryStatus.PENDING,
        },
        data: {
          status: DeliveryStatus.EXPIRED,
        },
      });
    }

    const grouped = await this.prisma.deliveryLog.groupBy({
      by: ['status'],
      where: { notificationId },
      _count: { _all: true },
    });

    const counts: Record<DeliveryStatus, number> & { TOTAL: number } = {
      PENDING: 0,
      SENT: 0,
      DELIVERED: 0,
      EXPIRED: 0,
      TOTAL: 0,
    };

    for (const row of grouped) {
      counts[row.status] = row._count._all;
      counts.TOTAL += row._count._all;
    }

    return {
      notificationId: notification.id,
      title: notification.title,
      priority: notification.priority,
      expiresAt: notification.expiresAt,
      createdAt: notification.createdAt,
      counts,
    };
  }

  private async dispatchToTargets(
    dto: BaseNotificationDto,
    targetDeviceIds: string[],
  ): Promise<DispatchSummary> {
    const uniqueDeviceIds = [...new Set(targetDeviceIds)];
    const expiresAt = this.resolveExpiresAt(dto.ttlSeconds);
    const priority = dto.priority ?? NotificationPriority.NORMAL;

    const { notification, logs } = await this.prisma.$transaction(async (tx) => {
      const createdNotification = await tx.notification.create({
        data: {
          title: dto.title,
          body: dto.body,
          payload:
            dto.payload !== undefined
              ? (dto.payload as Prisma.InputJsonValue)
              : undefined,
          priority,
          expiresAt,
        },
      });

      if (uniqueDeviceIds.length === 0) {
        return {
          notification: createdNotification,
          logs: [] as Array<{ id: string; deviceId: string }>,
        };
      }

      const createdLogs = await tx.deliveryLog.createManyAndReturn({
        data: uniqueDeviceIds.map((deviceId) => ({
          notificationId: createdNotification.id,
          deviceId,
          status: DeliveryStatus.PENDING,
        })),
        select: {
          id: true,
          deviceId: true,
        },
      });

      return {
        notification: createdNotification,
        logs: createdLogs,
      };
    });

    if (logs.length === 0) {
      return {
        notificationId: notification.id,
        targetedCount: 0,
        sentCount: 0,
        queuedCount: 0,
        expiresAt: notification.expiresAt,
        createdAt: notification.createdAt,
      };
    }

    const sentLogIds: string[] = [];
    const timestamp = notification.createdAt.toISOString();

    for (
      let i = 0;
      i < logs.length;
      i += NotificationsService.DISPATCH_BATCH_SIZE
    ) {
      const batch = logs.slice(i, i + NotificationsService.DISPATCH_BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (log) => {
          const pushPayload: PushMessagePayload = {
            messageId: log.id,
            notificationId: notification.id,
            title: notification.title,
            body: notification.body,
            payload: notification.payload ?? null,
            priority: notification.priority,
            timestamp,
          };

          const deliveredToSocket = await this.irisGateway.emitPushToDevice(
            log.deviceId,
            pushPayload,
          );
          return deliveredToSocket ? log.id : null;
        }),
      );

      for (const sentId of results) {
        if (sentId) sentLogIds.push(sentId);
      }
    }

    if (sentLogIds.length > 0) {
      await this.prisma.deliveryLog.updateMany({
        where: {
          id: { in: sentLogIds },
          status: DeliveryStatus.PENDING,
        },
        data: {
          status: DeliveryStatus.SENT,
          sentAt: new Date(),
        },
      });
    }

    return {
      notificationId: notification.id,
      targetedCount: logs.length,
      sentCount: sentLogIds.length,
      queuedCount: logs.length - sentLogIds.length,
      expiresAt: notification.expiresAt,
      createdAt: notification.createdAt,
    };
  }

  private resolveExpiresAt(ttlSeconds?: number): Date | null {
    if (ttlSeconds !== undefined) {
      return new Date(Date.now() + ttlSeconds * 1000);
    }

    const rawDefault = this.configService.get<string | number>(
      'DEFAULT_MESSAGE_TTL_SEC',
    );
    const defaultTtl = Number(rawDefault);
    if (Number.isFinite(defaultTtl) && defaultTtl > 0) {
      return new Date(Date.now() + defaultTtl * 1000);
    }

    return null;
  }
}
