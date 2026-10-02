import { IsNotEmpty, IsString } from 'class-validator';
import { TransactionStatus } from 'generated/prisma/enums';

export class TransferFxDto {
  @IsNotEmpty()
  @IsString()
  quoteId: string;

  @IsNotEmpty()
  @IsString()
  amount: string;

  @IsNotEmpty()
  @IsString()
  sourceWalletId: string;

  @IsNotEmpty()
  @IsString()
  targetWalletId: string;
}

export class TransferFxResponseDto {
  @IsNotEmpty()
  @IsString()
  quoteId: string;

  @IsNotEmpty()
  @IsString()
  transactionId: string;

  @IsNotEmpty()
  @IsString()
  sourceWalletId: string;

  @IsNotEmpty()
  @IsString()
  targetWalletId: string;

  @IsNotEmpty()
  @IsString()
  amount: string;

  @IsNotEmpty()
  @IsString()
  convertedAmount: string;

  @IsNotEmpty()
  @IsString()
  fromCurrency: string;

  @IsNotEmpty()
  @IsString()
  toCurrency: string;

  @IsNotEmpty()
  @IsString()
  status: TransactionStatus;

  @IsNotEmpty()
  @IsString()
  requestId: string;
}
