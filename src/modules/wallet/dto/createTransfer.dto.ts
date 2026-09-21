import { IsNotEmpty, IsString } from 'class-validator';

export class CreateTransferRequestDto {
  @IsString()
  @IsNotEmpty()
  amount: string;

  @IsString()
  @IsNotEmpty()
  targetWalletId: string;
}
