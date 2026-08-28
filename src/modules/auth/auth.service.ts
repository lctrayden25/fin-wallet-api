import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { hash } from 'argon2';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/wasm-compiler-edge';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(registerInput: RegisterDto) {
    const { email, password } = registerInput;

    const normalizedEmail = email.trim().toLowerCase();
    const isExistedUser = await this.prisma.users.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (isExistedUser) {
      throw new ConflictException('User already exists');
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
          throw new ConflictException('User already exists');
        }
      }
      throw error;
    }
  }
}
