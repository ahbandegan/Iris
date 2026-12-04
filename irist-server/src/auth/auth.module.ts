import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { SignOptions } from 'jsonwebtoken';
import { AuthService } from './auth.service';
import { AdminApiKeyGuard } from './guards/admin-api-key.guard';
import { DeviceJwtGuard } from './guards/device-jwt.guard';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const expiresIn = configService.get<string>(
          'JWT_EXPIRES_IN',
          '365d',
        ) as SignOptions['expiresIn'];

        return {
          secret: configService.getOrThrow<string>('JWT_SECRET'),
          signOptions: { expiresIn },
        };
      },
    }),
  ],
  providers: [AuthService, AdminApiKeyGuard, DeviceJwtGuard],
  exports: [AuthService, AdminApiKeyGuard, DeviceJwtGuard, JwtModule],
})
export class AuthModule {}
