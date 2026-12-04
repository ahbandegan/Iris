import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentDevice } from '../auth/decorators/current-device.decorator';
import { AdminApiKeyGuard } from '../auth/guards/admin-api-key.guard';
import { DeviceJwtGuard } from '../auth/guards/device-jwt.guard';
import { DevicesService } from './devices.service';
import { ListDevicesQueryDto } from './dto/list-devices-query.dto';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';

@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post('register')
  @HttpCode(HttpStatus.OK)
  register(@Body() dto: RegisterDeviceDto) {
    return this.devicesService.register(dto);
  }

  @Patch('me')
  @UseGuards(DeviceJwtGuard)
  updateMe(
    @CurrentDevice('deviceId') deviceId: string,
    @Body() dto: UpdateDeviceDto,
  ) {
    return this.devicesService.updateMe(deviceId, dto);
  }

  @Get()
  @UseGuards(AdminApiKeyGuard)
  findAll(@Query() query: ListDevicesQueryDto) {
    return this.devicesService.findAll(query);
  }

  @Get(':id')
  @UseGuards(AdminApiKeyGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.devicesService.findOne(id);
  }

  @Delete(':id')
  @UseGuards(AdminApiKeyGuard)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.devicesService.remove(id);
  }
}
