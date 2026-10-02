// import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Currency } from 'generated/prisma/enums';

export class GetFxQuoteDto {
  @IsNotEmpty()
  @IsEnum(Currency)
  //   @ApiProperty({
  //     enum: Currency,
  //     description: 'The base currency',
  //     example: Currency.HKD,
  //   })
  baseCurrency: Currency;

  @IsNotEmpty()
  @IsEnum(Currency)
  //   @ApiProperty({
  //     enum: Currency,
  //     description: 'The quote currency',
  //     example: Currency.JPY,
  //   })
  quoteCurrency: Currency;

  @IsOptional()
  @IsString()
  //   @ApiProperty({
  //     description: 'The amount to convert',
  //     example: '100',
  //   })
  amount?: string;
}

export class GetFxQuoteResponseDto {
  id: string;
  baseCurrency: Currency;
  quoteCurrency: Currency;
  rate: string;
  feeBps: number;
  expiresAt: Date;
  amount: string;
  convertedAmount?: string;
  requestId: string;
}
