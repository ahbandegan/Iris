import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { DeliveryStatus } from '@prisma/client';
import { isUUID } from 'class-validator';
import type { Namespace, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AckResponse,
  PushMessagePayload,
} from './interfaces/push-payload.interface';

interface IrisSocketData {
  deviceId?: string;
  deviceUuid?: string;
}

type IrisSocket = Socket<
  Record<string, any>,
  Record<string, any>,
  Record<string, any>,
  IrisSocketData
>;

/**
 * Real-time Socket.IO gateway on `/iris` handling device presence,
 * room orchestration, offline queue flushing, and at-least-once ACKs.
 */
@WebSocketGateway({
  namespace: '/iris',
  pingInterval: 25000,
  pingTimeout: 20000,
  cors: {
    origin: '*',
    credentials: false,
  },
})
export class IrisGateway
  implements
    OnGatewayInit<Namespace>,
    OnGatewayConnection<IrisSocket>,
    OnGatewayDisconnect<IrisSocket>
{
  private readonly logger = new Logger(IrisGateway.name);

  @WebSocketServer()
  private server?: Namespace;

  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Namespace): void {
    // Authenticate during the Socket.IO handshake so unauthenticated clients
    // cannot emit events before connection verification finishes.
    server.use((socket, next) => {
      this.authenticateSocket(socket as IrisSocket)
        .then(() => next())
        .catch((err: unknown) => {
          const message =
            err instanceof Error ? err.message : 'Unauthorized connection';
          next(new Error(message));
        });
    });

    this.logger.log('Iris Socket.IO gateway initialized on namespace /iris');
  }

  async handleConnection(client: IrisSocket): Promise<void> {
    try {
      if (!client.data.deviceId) {
        await this.authenticateSocket(client);
      }

      const deviceId = client.data.deviceId;
      if (!deviceId) {
        client.disconnect(true);
        return;
      }

      const subscriptions = await this.prisma.deviceTopic.findMany({
        where: { deviceId },
        select: { topic: { select: { name: true } } },
      });

      const roomsToJoin = [
        this.deviceRoom(deviceId),
        ...subscriptions.map((entry) => this.topicRoom(entry.topic.name)),
      ];
      await client.join(roomsToJoin);

      await this.prisma.device.update({
        where: { id: deviceId },
        data: {
          isOnline: true,
          lastSeenAt: new Date(),
        },
      });

      await this.flushOfflineQueue(deviceId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(
        `Disconnecting socket ${client.id} during connection setup: ${reason}`,
      );
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: IrisSocket): Promise<void> {
    const deviceId = client.data.deviceId;
    if (!deviceId || !this.server) {
      return;
    }

    try {
      const remainingSockets = await this.server
        .in(this.deviceRoom(deviceId))
        .fetchSockets();
      const hasActiveConnections = remainingSockets.some(
        (socket) => socket.id !== client.id,
      );

      if (!hasActiveConnections) {
        await this.prisma.device.updateMany({
          where: { id: deviceId },
          data: {
            isOnline: false,
            lastSeenAt: new Date(),
          },
        });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Failed to update presence on disconnect for device ${deviceId}: ${reason}`,
      );
    }
  }

  @SubscribeMessage('ack')
  async handleAck(
    @ConnectedSocket() client: IrisSocket,
    @MessageBody() body: unknown,
  ): Promise<AckResponse> {
    const deviceId = client.data.deviceId;
    if (!deviceId) {
      return { acknowledged: false, error: 'Unauthorized socket session' };
    }

    const messageId =
      body !== null &&
      typeof body === 'object' &&
      'messageId' in body &&
      typeof (body as { messageId: unknown }).messageId === 'string'
        ? (body as { messageId: string }).messageId.trim()
        : '';

    if (!messageId || !isUUID(messageId)) {
      return { acknowledged: false, error: 'Valid UUID messageId is required' };
    }

    const deliveryLog = await this.prisma.deliveryLog.findUnique({
      where: { id: messageId },
      select: { id: true, deviceId: true, status: true },
    });

    if (!deliveryLog || deliveryLog.deviceId !== deviceId) {
      return {
        acknowledged: false,
        messageId,
        error: 'Delivery log not found for this device',
      };
    }

    if (deliveryLog.status === DeliveryStatus.DELIVERED) {
      return { acknowledged: true, messageId };
    }

    if (deliveryLog.status === DeliveryStatus.EXPIRED) {
      return {
        acknowledged: false,
        messageId,
        error: 'Notification has expired',
      };
    }

    await this.prisma.deliveryLog.update({
      where: { id: messageId },
      data: {
        status: DeliveryStatus.DELIVERED,
        deliveredAt: new Date(),
      },
    });

    return { acknowledged: true, messageId };
  }

  /**
   * Flushes pending notifications queued while the device was offline.
   */
  async flushOfflineQueue(deviceId: string): Promise<void> {
    if (!this.server) {
      return;
    }

    const pendingLogs = await this.prisma.deliveryLog.findMany({
      where: {
        deviceId,
        status: DeliveryStatus.PENDING,
      },
      include: {
        notification: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    if (pendingLogs.length === 0) {
      return;
    }

    const now = new Date();
    const expiredIds: string[] = [];
    const validLogs: typeof pendingLogs = [];

    for (const log of pendingLogs) {
      if (log.notification.expiresAt && log.notification.expiresAt <= now) {
        expiredIds.push(log.id);
      } else {
        validLogs.push(log);
      }
    }

    if (expiredIds.length > 0) {
      await this.prisma.deliveryLog.updateMany({
        where: {
          id: { in: expiredIds },
          status: DeliveryStatus.PENDING,
        },
        data: {
          status: DeliveryStatus.EXPIRED,
        },
      });
    }

    if (validLogs.length === 0) {
      return;
    }

    const room = this.deviceRoom(deviceId);
    for (const log of validLogs) {
      const pushPayload: PushMessagePayload = {
        messageId: log.id,
        notificationId: log.notification.id,
        title: log.notification.title,
        body: log.notification.body,
        payload: log.notification.payload ?? null,
        priority: log.notification.priority,
        timestamp: log.notification.createdAt.toISOString(),
      };
      this.server.to(room).emit('push', pushPayload);
    }

    await this.prisma.deliveryLog.updateMany({
      where: {
        id: { in: validLogs.map((log) => log.id) },
        status: DeliveryStatus.PENDING,
      },
      data: {
        status: DeliveryStatus.SENT,
        sentAt: now,
      },
    });
  }

  /**
   * Emits a push notification to an online device if at least one active socket is connected.
   */
  async emitPushToDevice(
    deviceId: string,
    payload: PushMessagePayload,
  ): Promise<boolean> {
    if (!this.server) {
      return false;
    }

    const connected = await this.isDeviceConnected(deviceId);
    if (!connected) {
      return false;
    }

    this.server.to(this.deviceRoom(deviceId)).emit('push', payload);
    return true;
  }

  async isDeviceConnected(deviceId: string): Promise<boolean> {
    if (!this.server) {
      return false;
    }

    const sockets = await this.server
      .in(this.deviceRoom(deviceId))
      .fetchSockets();
    return sockets.length > 0;
  }

  joinDeviceToTopics(deviceId: string, topicNames: string[]): void {
    if (!this.server || topicNames.length === 0) {
      return;
    }

    const topicRooms = topicNames.map((name) => this.topicRoom(name));
    this.server.in(this.deviceRoom(deviceId)).socketsJoin(topicRooms);
  }

  leaveDeviceFromTopics(deviceId: string, topicNames: string[]): void {
    if (!this.server || topicNames.length === 0) {
      return;
    }

    const topicRooms = topicNames.map((name) => this.topicRoom(name));
    this.server.in(this.deviceRoom(deviceId)).socketsLeave(topicRooms);
  }

  disconnectDevice(deviceId: string): void {
    if (!this.server) {
      return;
    }

    this.server.in(this.deviceRoom(deviceId)).disconnectSockets(true);
  }

  getConnectedClientsCount(): number {
    return this.server?.sockets?.size ?? 0;
  }

  deviceRoom(deviceId: string): string {
    return `device:${deviceId}`;
  }

  topicRoom(topicName: string): string {
    return `topic:${topicName}`;
  }

  private async authenticateSocket(client: IrisSocket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      throw new Error('Missing authentication token');
    }

    const verified = await this.authService.verifyDeviceToken(token);
    client.data.deviceId = verified.deviceId;
    client.data.deviceUuid = verified.deviceUuid;
  }

  private extractToken(client: IrisSocket): string | null {
    const authToken: unknown = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return this.stripBearerPrefix(authToken);
    }

    const queryToken = client.handshake.query?.token;
    const rawQueryToken = Array.isArray(queryToken)
      ? queryToken[0]
      : queryToken;
    if (typeof rawQueryToken === 'string' && rawQueryToken.trim()) {
      return this.stripBearerPrefix(rawQueryToken);
    }

    const authHeader = client.handshake.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.trim()) {
      return this.stripBearerPrefix(authHeader);
    }

    return null;
  }

  private stripBearerPrefix(rawToken: string): string {
    const trimmed = rawToken.trim();
    return trimmed.toLowerCase().startsWith('bearer ')
      ? trimmed.slice(7).trim()
      : trimmed;
  }
}
