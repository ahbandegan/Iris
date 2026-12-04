import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdateDeviceDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  appVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  deviceModel?: string;

  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  userId?: string | null;
}
