import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { IrisGateway } from '../gateway/iris.gateway';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly irisGateway: IrisGateway,
  ) {}

  async check() {
    const connectedClients = this.irisGateway.getConnectedClientsCount();
    const timestamp = new Date().toISOString();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        connectedClients,
        timestamp,
      });
    }

    return {
      status: 'ok',
      database: 'up',
      connectedClients,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp,
    };
  }
}
