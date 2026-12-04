import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminApiKeyGuard } from '../auth/guards/admin-api-key.guard';
import { BroadcastNotificationDto } from './dto/broadcast-notification.dto';
import { MulticastNotificationDto } from './dto/multicast-notification.dto';
import { SendNotificationDto } from './dto/send-notification.dto';
import { TopicNotificationDto } from './dto/topic-notification.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(AdminApiKeyGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post('send')
  send(@Body() dto: SendNotificationDto) {
    return this.notificationsService.send(dto);
  }

  @Post('multicast')
  multicast(@Body() dto: MulticastNotificationDto) {
    return this.notificationsService.multicast(dto);
  }

  @Post('topic')
  sendToTopic(@Body() dto: TopicNotificationDto) {
    return this.notificationsService.sendToTopic(dto);
  }

  @Post('broadcast')
  broadcast(@Body() dto: BroadcastNotificationDto) {
    return this.notificationsService.broadcast(dto);
  }

  @Get(':id/status')
  getStatus(@Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.getStatus(id);
  }
}
