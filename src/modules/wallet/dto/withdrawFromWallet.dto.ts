import { IsNotEmpty, IsString } from 'class-validator';

export class WithdrawFromWalletDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}
