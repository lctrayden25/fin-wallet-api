import { IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class CompleteKeyDto {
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
