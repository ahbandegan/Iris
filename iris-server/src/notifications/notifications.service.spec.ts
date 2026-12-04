import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DeliveryStatus, NotificationPriority } from '@prisma/client';
import type { IrisGateway } from '../gateway/iris.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: {
    device: { findMany: jest.Mock };
    topic: { findUnique: jest.Mock };
    notification: { create: jest.Mock; findUnique: jest.Mock };
    deliveryLog: {
      createManyAndReturn: jest.Mock;
      updateMany: jest.Mock;
      groupBy: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let irisGateway: { emitPushToDevice: jest.Mock };
  let configService: { get: jest.Mock };

  beforeEach(() => {
    prisma = {
      device: { findMany: jest.fn() },
      topic: { findUnique: jest.fn() },
      notification: { create: jest.fn(), findUnique: jest.fn() },
      deliveryLog: {
        createManyAndReturn: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        groupBy: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb(prisma),
      ),
    };
    irisGateway = {
      emitPushToDevice: jest.fn(),
    };
    configService = {
      get: jest.fn().mockReturnValue('86400'),
    };

    service = new NotificationsService(
      prisma as unknown as PrismaService,
      irisGateway as unknown as IrisGateway,
      configService as unknown as ConfigService,
    );
  });

  it('rejects /send when neither deviceId nor userId is provided', async () => {
    await expect(
      service.send({ title: 'Hi', body: 'Test' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('dispatches to online devices and leaves offline ones PENDING', async () => {
    const devOnline = '11111111-1111-4111-8111-111111111111';
    const devOffline = '22222222-2222-4222-8222-222222222222';
    const createdAt = new Date();

    prisma.device.findMany.mockResolvedValue([
      { id: devOnline },
      { id: devOffline },
    ]);
    prisma.notification.create.mockResolvedValue({
      id: '99999999-9999-4999-8999-999999999999',
      title: 'Order Update',
      body: 'Shipped!',
      payload: { orderId: 12 },
      priority: NotificationPriority.HIGH,
      expiresAt: new Date(Date.now() + 60_000),
      createdAt,
    });
    prisma.deliveryLog.createManyAndReturn.mockResolvedValue([
      { id: 'log-online', deviceId: devOnline },
      { id: 'log-offline', deviceId: devOffline },
    ]);
    irisGateway.emitPushToDevice
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const result = await service.multicast({
      deviceIds: [devOnline, devOffline],
      title: 'Order Update',
      body: 'Shipped!',
      payload: { orderId: 12 },
      priority: NotificationPriority.HIGH,
      ttlSeconds: 60,
    });

    expect(prisma.deliveryLog.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['log-online'] },
        status: DeliveryStatus.PENDING,
      },
      data: {
        status: DeliveryStatus.SENT,
        sentAt: expect.any(Date),
      },
    });
    expect(result).toMatchObject({
      notificationId: '99999999-9999-4999-8999-999999999999',
      targetedCount: 2,
      sentCount: 1,
      queuedCount: 1,
      missingDeviceIds: [],
    });
  });

  it('aggregates delivery status counts accurately', async () => {
    const notifId = '99999999-9999-4999-8999-999999999999';
    prisma.notification.findUnique.mockResolvedValue({
      id: notifId,
      title: 'Campaign',
      priority: NotificationPriority.NORMAL,
      expiresAt: null,
      createdAt: new Date(),
    });
    prisma.deliveryLog.groupBy.mockResolvedValue([
      { status: DeliveryStatus.SENT, _count: { _all: 3 } },
      { status: DeliveryStatus.DELIVERED, _count: { _all: 5 } },
    ]);

    const status = await service.getStatus(notifId);

    expect(status.counts).toEqual({
      PENDING: 0,
      SENT: 3,
      DELIVERED: 5,
      EXPIRED: 0,
      TOTAL: 8,
    });
  });

  it('throws NotFoundException for unknown notification status lookup', async () => {
    prisma.notification.findUnique.mockResolvedValue(null);
    await expect(
      service.getStatus('99999999-9999-4999-8999-999999999999'),
    ).rejects.toThrow(NotFoundException);
  });
});
