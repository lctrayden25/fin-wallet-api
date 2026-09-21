import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterRequestDto } from './dto/register.dto';
import { LoginRequestDto, LoginResponseDto } from './dto/login.dto';
import { AuthGuard } from './auth.guard';
import type { Request } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @HttpCode(HttpStatus.CREATED)
  @Post('register')
  async register(@Body() body: RegisterRequestDto, @Req() req: Request) {
    return await this.authService.register(body, req);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body() body: LoginRequestDto,
    @Req() req: Request,
  ): Promise<LoginResponseDto> {
    return await this.authService.login(body, req);
  }

  @UseGuards(AuthGuard)
  @Get('me')
  myProfile(@Req() req: Request) {
    return req['user'] as {
      id: string;
      email: string;
      created_at: Date;
    };
  }
}
