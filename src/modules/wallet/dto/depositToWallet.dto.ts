import { IsNotEmpty, IsString } from 'class-validator';

export class DepositToWalletRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}

export class DepositToWalletResponse {}
