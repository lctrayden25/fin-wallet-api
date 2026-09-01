import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsString } from 'class-validator';
import { Currency } from 'generated/prisma/enums';

export class CreateWalletDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ type: String, example: 'test@example.com' })
  user_id: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ type: String, example: 'HKD' })
  currency: Currency;

  @IsNumber()
  @IsNotEmpty()
  @ApiProperty({ type: Number, example: 1000 })
  balance: number;
}
