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
import { RegisterDto } from './dto/register.dto';
import { LoginDto, LoginResponseDto } from './dto/login.dto';
import { AuthGuard } from './auth.guard';
import type { Request } from 'express';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @HttpCode(HttpStatus.CREATED)
  @Post('register')
  async register(@Body() body: RegisterDto, @Req() req: Request) {
    return await this.authService.register(body, req);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body() body: LoginDto,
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
