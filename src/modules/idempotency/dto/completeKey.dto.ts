import { IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class CompleteKeyDto {
  // @IsString()
  // @IsNotEmpty()
  // userId: string;

  @IsString()
  @IsNotEmpty()
  key: string;

  @IsNumber()
  responseCode: number;

  @IsString()
  @IsNotEmpty()
  responseBody: string;
}
