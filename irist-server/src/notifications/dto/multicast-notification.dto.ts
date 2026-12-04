import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';
import { BaseNotificationDto } from './base-notification.dto';

export class MulticastNotificationDto extends BaseNotificationDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  deviceIds: string[];
}
