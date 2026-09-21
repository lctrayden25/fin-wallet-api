import { IsNotEmpty, IsString } from 'class-validator';
import { Currency, TransactionStatus } from 'generated/prisma/enums';
import { ApiCode } from 'src/common/utils/apiCode';

export class DepositToWalletRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}

export class DepositToWalletResponseDto {
  id: string;
  sourceWalletId: string;
  status: TransactionStatus;
  amount: string;
  currency: Currency;
  requestId: string;
}

export class DepositToWalletResponseErrorDto {
  apiCode: ApiCode;
  message: string;
  requestId: string;
}
