import type { Request } from 'express';

export interface JwtDevicePayload {
  sub: string;
  deviceUuid?: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedDevice {
  deviceId: string;
  deviceUuid?: string;
}

export interface AuthenticatedDeviceRequest extends Request {
  device?: AuthenticatedDevice;
}
