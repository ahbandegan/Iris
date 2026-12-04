import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentDevice } from '../auth/decorators/current-device.decorator';
import { AdminApiKeyGuard } from '../auth/guards/admin-api-key.guard';
import { DeviceJwtGuard } from '../auth/guards/device-jwt.guard';
import { TopicSubscriptionDto } from './dto/topic-subscription.dto';
import { TopicsService } from './topics.service';

@Controller('topics')
export class TopicsController {
  constructor(private readonly topicsService: TopicsService) {}

  @Post('subscribe')
  @HttpCode(HttpStatus.OK)
  @UseGuards(DeviceJwtGuard)
  subscribe(
    @CurrentDevice('deviceId') deviceId: string,
    @Body() dto: TopicSubscriptionDto,
  ) {
    return this.topicsService.subscribe(deviceId, dto);
  }

  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  @UseGuards(DeviceJwtGuard)
  unsubscribe(
    @CurrentDevice('deviceId') deviceId: string,
    @Body() dto: TopicSubscriptionDto,
  ) {
    return this.topicsService.unsubscribe(deviceId, dto);
  }

  @Get()
  @UseGuards(AdminApiKeyGuard)
  findAll() {
    return this.topicsService.findAll();
  }
}
