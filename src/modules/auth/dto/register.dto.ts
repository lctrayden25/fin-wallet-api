import { ApiProperty } from '@nestjs/swagger';
import { IsDate, IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';

export class RegisterRequestDto {
  @IsEmail()
  @IsNotEmpty()
  @IsString()
  @ApiProperty({ type: String, example: 'test@example.com' })
  email: string;

  @IsString()
  @IsNotEmpty()
  @Length(8, 32, { message: 'Password must be between 8 and 32 characters' })
  @ApiProperty({ type: String, example: 'password123' })
  password: string;
}

export class RegisterResponseDto {
  @IsString()
  id: string;

  @IsEmail()
  @IsNotEmpty()
  @IsString()
  @ApiProperty({ type: String, example: 'test@example.com' })
  email: string;

  @IsDate()
  @IsNotEmpty()
  @ApiProperty({ type: Date, example: new Date() })
  created_at: Date;
}
