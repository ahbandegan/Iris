import { NotFoundException } from '@nestjs/common';
import type { AuthService } from '../auth/auth.service';
import type { IrisGateway } from '../gateway/iris.gateway';
import type { PrismaService } from '../prisma/prisma.service';
import { DevicesService } from './devices.service';

describe('DevicesService', () => {
  let service: DevicesService;
  let prisma: {
    device: {
      upsert: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let authService: { signDeviceToken: jest.Mock };
  let irisGateway: { disconnectDevice: jest.Mock };

  beforeEach(() => {
    prisma = {
      device: {
        upsert: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn((actions: Promise<unknown>[]) =>
        Promise.all(actions),
      ),
    };
    authService = {
      signDeviceToken: jest.fn().mockResolvedValue('signed-jwt-token'),
    };
    irisGateway = {
      disconnectDevice: jest.fn(),
    };

    service = new DevicesService(
      prisma as unknown as PrismaService,
      authService as unknown as AuthService,
      irisGateway as unknown as IrisGateway,
    );
  });

  it('upserts device on register and returns signed accessToken', async () => {
    const device = {
      id: '11111111-1111-4111-8111-111111111111',
      deviceUuid: 'android-uuid-01',
      userId: 'user-42',
      platform: 'ANDROID',
    };
    prisma.device.upsert.mockResolvedValue(device);

    const result = await service.register({
      deviceUuid: 'android-uuid-01',
      userId: 'user-42',
    });

    expect(prisma.device.upsert).toHaveBeenCalledTimes(1);
    expect(authService.signDeviceToken).toHaveBeenCalledWith(
      device.id,
      device.deviceUuid,
    );
    expect(result).toEqual({
      device,
      accessToken: 'signed-jwt-token',
    });
  });

  it('disconnects active socket and deletes device on remove', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    prisma.device.findUnique.mockResolvedValue({ id });
    prisma.device.delete.mockResolvedValue({ id });

    const result = await service.remove(id);

    expect(irisGateway.disconnectDevice).toHaveBeenCalledWith(id);
    expect(prisma.device.delete).toHaveBeenCalledWith({ where: { id } });
    expect(result).toEqual({ deleted: true, id });
  });

  it('throws NotFoundException when removing unknown device', async () => {
    prisma.device.findUnique.mockResolvedValue(null);
    await expect(
      service.remove('11111111-1111-4111-8111-111111111111'),
    ).rejects.toThrow(NotFoundException);
  });
});
