import { Injectable, NotFoundException } from '@nestjs/common';
import type { Device, Prisma } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { IrisGateway } from '../gateway/iris.gateway';
import { PrismaService } from '../prisma/prisma.service';
import type { ListDevicesQueryDto } from './dto/list-devices-query.dto';
import type { RegisterDeviceDto } from './dto/register-device.dto';
import type { UpdateDeviceDto } from './dto/update-device.dto';

export interface RegisterDeviceResult {
  device: Device;
  accessToken: string;
}

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly irisGateway: IrisGateway,
  ) {}

  async register(dto: RegisterDeviceDto): Promise<RegisterDeviceResult> {
    const now = new Date();
    const updateData: Prisma.DeviceUpdateInput = {
      lastSeenAt: now,
    };

    if (dto.userId !== undefined) updateData.userId = dto.userId;
    if (dto.platform !== undefined) updateData.platform = dto.platform;
    if (dto.appVersion !== undefined) updateData.appVersion = dto.appVersion;
    if (dto.deviceModel !== undefined) updateData.deviceModel = dto.deviceModel;

    const device = await this.prisma.device.upsert({
      where: { deviceUuid: dto.deviceUuid },
      create: {
        deviceUuid: dto.deviceUuid,
        userId: dto.userId,
        platform: dto.platform ?? 'ANDROID',
        appVersion: dto.appVersion,
        deviceModel: dto.deviceModel,
        lastSeenAt: now,
      },
      update: updateData,
    });

    const accessToken = await this.authService.signDeviceToken(
      device.id,
      device.deviceUuid,
    );

    return { device, accessToken };
  }

  async updateMe(deviceId: string, dto: UpdateDeviceDto): Promise<Device> {
    const data: Prisma.DeviceUpdateInput = {
      lastSeenAt: new Date(),
    };

    if (dto.appVersion !== undefined) data.appVersion = dto.appVersion;
    if (dto.deviceModel !== undefined) data.deviceModel = dto.deviceModel;
    if (dto.userId !== undefined) data.userId = dto.userId;

    const existing = await this.prisma.device.findUnique({
      where: { id: deviceId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException(`Device ${deviceId} not found`);
    }

    return this.prisma.device.update({
      where: { id: deviceId },
      data,
    });
  }

  async findAll(query: ListDevicesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.DeviceWhereInput = {};
    if (query.isOnline !== undefined) where.isOnline = query.isOnline;
    if (query.userId !== undefined) where.userId = query.userId;
    if (query.platform !== undefined) where.platform = query.platform;

    const [data, total] = await this.prisma.$transaction([
      this.prisma.device.findMany({
        where,
        skip,
        take: limit,
        orderBy: { lastSeenAt: 'desc' },
        include: {
          _count: {
            select: {
              topics: true,
              deliveryLogs: true,
            },
          },
        },
      }),
      this.prisma.device.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findOne(id: string) {
    const device = await this.prisma.device.findUnique({
      where: { id },
      include: {
        topics: {
          include: {
            topic: {
              select: { id: true, name: true },
            },
          },
          orderBy: { joinedAt: 'desc' },
        },
        deliveryLogs: {
          take: 50,
          orderBy: { createdAt: 'desc' },
          include: {
            notification: {
              select: {
                id: true,
                title: true,
                body: true,
                priority: true,
                expiresAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    if (!device) {
      throw new NotFoundException(`Device ${id} not found`);
    }

    return device;
  }

  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.device.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException(`Device ${id} not found`);
    }

    this.irisGateway.disconnectDevice(id);
    await this.prisma.device.delete({ where: { id } });

    return { deleted: true, id };
  }
}
