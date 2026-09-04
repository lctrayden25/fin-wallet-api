import { IsNotEmpty, IsString } from 'class-validator';

export class DepositToWalletDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}
