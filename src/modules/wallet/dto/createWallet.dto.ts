import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { Currency, WalletStatus } from 'generated/prisma/enums';

export class CreateWalletRequestDto {
  @IsNotEmpty()
  @IsEnum(Currency)
  @ApiProperty({ type: String, enum: Currency, example: Currency.HKD })
  currency: Currency;
}

export class CreateWalletResponseDto {
  id: string;
  user_id: string;
  currency: Currency;
  balance: string;
  status: WalletStatus;
}
