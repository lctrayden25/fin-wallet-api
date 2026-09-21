import {
  ConflictException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { RegisterRequestDto, RegisterResponseDto } from './dto/register.dto';
import { hash, verify } from 'argon2';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/wasm-compiler-edge';
import { LoginRequestDto, LoginResponseDto } from './dto/login.dto';
import { JwtService } from '@nestjs/jwt';
import { ApiCode } from 'src/common/utils/apiCode';
import { Request } from 'express';

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  onModuleInit() {
    console.log('AuthService initialized');
  }

  async register(
    registerInput: RegisterRequestDto,
    req: Request,
  ): Promise<RegisterResponseDto> {
    const { email, password } = registerInput;

    const normalizedEmail = email.trim().toLowerCase();
    const isExistedUser = await this.prisma.users.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (isExistedUser) {
      throw new ConflictException({
        apiCode: ApiCode.AUTH_USER_ALREADY_EXISTS,
        message: 'User already exists',
        requestId: req.requestId,
      });
    }

    const hashedPassword = await hash(password);
    try {
      const newUser = await this.prisma.users.create({
        data: {
          email: normalizedEmail,
          password_hash: hashedPassword,
        },
        select: {
          id: true,
          email: true,
          created_at: true,
        },
      });

      return newUser;
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException({
            apiCode: ApiCode.AUTH_USER_ALREADY_EXISTS,
            message: 'User already exists',
            requestId: req.requestId,
          });
        }
      }
      throw error;
    }
  }

  async login(
    loginInput: LoginRequestDto,
    req: Request,
  ): Promise<LoginResponseDto> {
    const { email, password } = loginInput;
    const normalizedEmail = email.trim().toLowerCase();
    const foundUser = await this.prisma.users.findUnique({
      where: {
        email: normalizedEmail,
      },
      select: {
        id: true,
        email: true,
        password_hash: true,
      },
    });

    if (!foundUser) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid credentials',
        requestId: req.requestId,
      });
    }

    const isPasswordValid = await verify(foundUser?.password_hash, password);
    if (!isPasswordValid) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid credentials',
        requestId: req.requestId,
      });
    }

    const payload = { sub: foundUser.id, email: foundUser.email };
    const accessToken = await this.jwtService.signAsync(payload);

    return {
      id: foundUser.id,
      email: foundUser.email,
      accessToken,
    };
  }
}
