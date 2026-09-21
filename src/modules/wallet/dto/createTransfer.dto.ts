import { IsNotEmpty, IsString } from 'class-validator';
import { Currency, TransactionStatus } from 'generated/prisma/enums';

export class CreateTransferRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;

  @IsString()
  @IsNotEmpty()
  targetWalletId: string;
}

export class CreateTransferResponseDto {
  id: string;
  sourceWalletId: string;
  targetWalletId: string;
  status: TransactionStatus;
  amount: string;
  currency: Currency;
  requestId: string;
}
