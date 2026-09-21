import { IsNotEmpty, IsString } from 'class-validator';
import { Currency, TransactionStatus } from 'generated/prisma/enums';
import { ApiCode } from 'src/common/utils/apiCode';

export class WithdrawFromWalletRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}

export class WithdrawFromWalletResponseDto {
  id: string;
  sourceWalletId: string;
  status: TransactionStatus;
  amount: string;
  currency: Currency;
  requestId: string;
}

export class WithdrawFromWalletResponseErrorDto {
  apiCode: ApiCode;
  message: string;
  status: TransactionStatus;
  key: string;
  requestId: string;
}
