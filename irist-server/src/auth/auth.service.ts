import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AuthenticatedDevice,
  JwtDevicePayload,
} from './interfaces/authenticated-device.interface';

/**
 * Issues and verifies device JWT tokens across REST endpoints and WebSocket handshakes.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Signs a long-lived JWT with the device's database UUID as `sub`.
   */
  async signDeviceToken(deviceId: string, deviceUuid: string): Promise<string> {
    return this.jwtService.signAsync({
      sub: deviceId,
      deviceUuid,
    });
  }

  /**
   * Verifies a device JWT and confirms the device record still exists.
   */
  async verifyDeviceToken(token: string): Promise<AuthenticatedDevice> {
    const secret = this.configService.getOrThrow<string>('JWT_SECRET');

    let payload: JwtDevicePayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtDevicePayload>(token, {
        secret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired device token');
    }

    if (!payload?.sub || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Malformed device token payload');
    }

    const device = await this.prisma.device.findUnique({
      where: { id: payload.sub },
      select: { id: true, deviceUuid: true },
    });

    if (!device) {
      throw new UnauthorizedException('Device is not registered');
    }

    return {
      deviceId: device.id,
      deviceUuid: device.deviceUuid,
    };
  }
}
