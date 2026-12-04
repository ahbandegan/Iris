import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  AuthenticatedDevice,
  AuthenticatedDeviceRequest,
} from '../interfaces/authenticated-device.interface';

/**
 * Extracts the authenticated device (or one of its fields) injected by DeviceJwtGuard.
 */
export const CurrentDevice = createParamDecorator(
  (
    field: keyof AuthenticatedDevice | undefined,
    ctx: ExecutionContext,
  ): AuthenticatedDevice | string | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedDeviceRequest>();
    const device = request.device;

    if (!device) {
      throw new UnauthorizedException('Authenticated device context is missing');
    }

    return field ? device[field] : device;
  },
);
