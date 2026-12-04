import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/**
 * Protects administrative and notification-dispatch routes using the `x-api-key` header.
 */
@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const rawHeader = request.headers['x-api-key'];
    const providedKey = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    const configuredKey = this.configService.get<string>('ADMIN_API_KEY');

    if (!configuredKey || !providedKey) {
      throw new UnauthorizedException('Invalid or missing admin API key');
    }

    if (!this.safeEqual(providedKey, configuredKey)) {
      throw new UnauthorizedException('Invalid or missing admin API key');
    }

    return true;
  }

  private safeEqual(a: string, b: string): boolean {
    // Compare fixed-length SHA-256 digests to prevent timing side-channels on key length.
    const digestA = createHash('sha256').update(a).digest();
    const digestB = createHash('sha256').update(b).digest();
    return timingSafeEqual(digestA, digestB);
  }
}
