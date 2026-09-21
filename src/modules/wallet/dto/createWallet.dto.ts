import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { Currency } from 'generated/prisma/enums';

export class CreateWalletRequestDto {
  @IsNotEmpty()
  @IsEnum(Currency)
  @ApiProperty({ type: String, enum: Currency, example: Currency.HKD })
  currency: Currency;
}

export class CreateWalletResponse {}
