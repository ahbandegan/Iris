import { DeliveryStatus, NotificationPriority } from '@prisma/client';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../prisma/prisma.service';
import { IrisGateway } from './iris.gateway';

describe('IrisGateway', () => {
  let gateway: IrisGateway;
  let authService: { verifyDeviceToken: jest.Mock };
  let prisma: {
    deviceTopic: { findMany: jest.Mock };
    device: { update: jest.Mock; updateMany: jest.Mock };
    deliveryLog: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let emitMock: jest.Mock;
  let fetchSocketsMock: jest.Mock;

  beforeEach(() => {
    authService = {
      verifyDeviceToken: jest.fn().mockResolvedValue({
        deviceId: '11111111-1111-4111-8111-111111111111',
        deviceUuid: 'uuid-1',
      }),
    };
    prisma = {
      deviceTopic: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ topic: { name: 'breaking' } }]),
      },
      device: {
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      deliveryLog: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    gateway = new IrisGateway(
      authService as unknown as AuthService,
      prisma as unknown as PrismaService,
    );

    emitMock = jest.fn();
    fetchSocketsMock = jest.fn().mockResolvedValue([]);
    (gateway as unknown as { server: unknown }).server = {
      to: jest.fn().mockReturnValue({ emit: emitMock }),
      in: jest.fn().mockReturnValue({ fetchSockets: fetchSocketsMock }),
      sockets: { size: 1 },
    };
  });

  it('authenticates, joins rooms, marks online, and flushes valid vs expired queue', async () => {
    const pastDate = new Date(Date.now() - 60_000);
    const futureDate = new Date(Date.now() + 60_000);
    const createdAt = new Date();

    prisma.deliveryLog.findMany.mockResolvedValue([
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        deviceId: '11111111-1111-4111-8111-111111111111',
        status: DeliveryStatus.PENDING,
        notification: {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          title: 'Expired',
          body: 'Old message',
          payload: null,
          priority: NotificationPriority.NORMAL,
          expiresAt: pastDate,
          createdAt,
        },
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        deviceId: '11111111-1111-4111-8111-111111111111',
        status: DeliveryStatus.PENDING,
        notification: {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          title: 'Hello',
          body: 'Pending push',
          payload: { route: '/inbox' },
          priority: NotificationPriority.HIGH,
          expiresAt: futureDate,
          createdAt,
        },
      },
    ]);

    const joinMock = jest.fn().mockResolvedValue(undefined);
    const disconnectMock = jest.fn();
    const socket = {
      id: 'sock-1',
      handshake: { auth: { token: 'valid-jwt' }, query: {}, headers: {} },
      data: {},
      join: joinMock,
      disconnect: disconnectMock,
    };

    await gateway.handleConnection(socket as never);

    expect(disconnectMock).not.toHaveBeenCalled();
    expect(joinMock).toHaveBeenCalledWith([
      'device:11111111-1111-4111-8111-111111111111',
      'topic:breaking',
    ]);
    expect(prisma.device.update).toHaveBeenCalledWith({
      where: { id: '11111111-1111-4111-8111-111111111111' },
      data: { isOnline: true, lastSeenAt: expect.any(Date) },
    });
    expect(prisma.deliveryLog.updateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: { in: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'] },
        status: DeliveryStatus.PENDING,
      },
      data: { status: DeliveryStatus.EXPIRED },
    });
    expect(emitMock).toHaveBeenCalledWith('push', {
      messageId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      notificationId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      title: 'Hello',
      body: 'Pending push',
      payload: { route: '/inbox' },
      priority: NotificationPriority.HIGH,
      timestamp: createdAt.toISOString(),
    });
    expect(prisma.deliveryLog.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: { in: ['cccccccc-cccc-4ccc-8ccc-cccccccccccc'] },
        status: DeliveryStatus.PENDING,
      },
      data: { status: DeliveryStatus.SENT, sentAt: expect.any(Date) },
    });
  });

  it('disconnects immediately when connection token is missing or invalid', async () => {
    authService.verifyDeviceToken.mockRejectedValue(new Error('Invalid token'));
    const disconnectMock = jest.fn();
    const socket = {
      id: 'sock-bad',
      handshake: { auth: {}, query: {}, headers: {} },
      data: {},
      join: jest.fn(),
      disconnect: disconnectMock,
    };

    await gateway.handleConnection(socket as never);
    expect(disconnectMock).toHaveBeenCalledWith(true);
  });

  it('acknowledges delivery log belonging to connected device', async () => {
    const messageId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    prisma.deliveryLog.findUnique.mockResolvedValue({
      id: messageId,
      deviceId: '11111111-1111-4111-8111-111111111111',
      status: DeliveryStatus.SENT,
    });

    const response = await gateway.handleAck(
      {
        data: { deviceId: '11111111-1111-4111-8111-111111111111' },
      } as never,
      { messageId },
    );

    expect(prisma.deliveryLog.update).toHaveBeenCalledWith({
      where: { id: messageId },
      data: {
        status: DeliveryStatus.DELIVERED,
        deliveredAt: expect.any(Date),
      },
    });
    expect(response).toEqual({ acknowledged: true, messageId });
  });

  it('marks device offline on disconnect when no other sockets remain', async () => {
    fetchSocketsMock.mockResolvedValue([]);
    await gateway.handleDisconnect({
      id: 'sock-1',
      data: { deviceId: '11111111-1111-4111-8111-111111111111' },
    } as never);

    expect(prisma.device.updateMany).toHaveBeenCalledWith({
      where: { id: '11111111-1111-4111-8111-111111111111' },
      data: { isOnline: false, lastSeenAt: expect.any(Date) },
    });
  });
});
