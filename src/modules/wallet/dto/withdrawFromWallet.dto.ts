import { IsNotEmpty, IsString } from 'class-validator';

export class WithdrawFromWalletRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;
}
