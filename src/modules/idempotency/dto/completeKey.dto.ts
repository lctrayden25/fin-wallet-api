import { IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class CompleteKeyRequestDto {
  @IsString()
  userId?: string | undefined;

  @IsString()
  @IsNotEmpty()
  key: string;

  @IsNumber()
  responseCode?: number;

  @IsString()
  @IsNotEmpty()
  responseBody: unknown;
}
