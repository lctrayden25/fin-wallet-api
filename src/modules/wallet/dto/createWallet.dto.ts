import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';
import { Currency } from 'generated/prisma/enums';

export class CreateWalletDto {
  // @IsString()
  // @IsNotEmpty()
  // @ApiProperty({ type: String, example: 'test@example.com' })
  // user_id: string;

  @IsNotEmpty()
  @IsEnum(Currency)
  @ApiProperty({ type: String, enum: Currency, example: Currency.HKD })
  currency: Currency;

  // @IsNumber()
  // @IsNotEmpty()
  // @ApiProperty({ type: Number, example: 1000 })
  // balance: number;
}
