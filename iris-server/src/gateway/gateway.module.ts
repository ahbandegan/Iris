import { Module } from '@nestjs/common';
import { IrisGateway } from './iris.gateway';

@Module({
  providers: [IrisGateway],
  exports: [IrisGateway],
})
export class GatewayModule {}
