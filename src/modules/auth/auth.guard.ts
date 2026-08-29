import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractTokenFromHeader(request) as string;

    if (!token) throw new UnauthorizedException();

    try {
      const payload = await this.jwtService.verifyAsync<{ email: string }>(
        token,
      );

      const foundUser = await this.prisma.users.findUnique({
        where: {
          email: payload.email,
        },
        select: {
          id: true,
          email: true,
          created_at: true,
        },
      });

      if (!foundUser) throw new UnauthorizedException();

      request['user'] = foundUser;
    } catch (error) {
      console.error(error);
      throw new UnauthorizedException();
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    try {
      const authorizationHeader = request?.headers['authorization'] as string;
      if (!authorizationHeader) {
        return undefined;
      }
      const [type, token] = authorizationHeader.split(' ') ?? [];
      return type === 'Bearer' ? token : undefined;
    } catch (error) {
      console.error(error);
      throw new UnauthorizedException();
    }
  }
}
