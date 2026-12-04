import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { AuthService } from '../auth.service';
import type { AuthenticatedDeviceRequest } from '../interfaces/authenticated-device.interface';
import { DeviceJwtGuard } from './device-jwt.guard';

describe('DeviceJwtGuard', () => {
  const createContext = (request: Partial<AuthenticatedDeviceRequest>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as unknown as ExecutionContext;

  it('attaches authenticated device on valid Bearer token', async () => {
    const authService = {
      verifyDeviceToken: jest
        .fn()
        .mockResolvedValue({ deviceId: 'dev-1', deviceUuid: 'uuid-1' }),
    } as unknown as AuthService;

    const guard = new DeviceJwtGuard(authService);
    const req: Partial<AuthenticatedDeviceRequest> = {
      headers: { authorization: 'Bearer valid-jwt' },
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.device).toEqual({ deviceId: 'dev-1', deviceUuid: 'uuid-1' });
  });

  it('rejects requests without Bearer token', async () => {
    const authService = {
      verifyDeviceToken: jest.fn(),
    } as unknown as AuthService;

    const guard = new DeviceJwtGuard(authService);
    await expect(
      guard.canActivate(createContext({ headers: {} })),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      guard.canActivate(
        createContext({ headers: { authorization: 'Basic abc' } }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });
});
