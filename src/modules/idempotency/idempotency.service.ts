import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
// import { ClaimKeyDto } from './dto/claimKey.dto';
import { Request } from 'express';
import { validate as isUUID } from 'uuid';
import { createHash } from 'crypto';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/wasm-compiler-edge';
import { IdempotencyKeyStatus } from 'generated/prisma/enums';
import { CompleteKeyDto } from './dto/completeKey.dto';
import { IDEMPOTENCY_KEY_HEADER } from 'src/common/utils/constants';

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {
    console.log('IdempotencyService constructor');
  }

  hashPayload(payload: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(payload ?? {}))
      .digest('hex');
  }

  async claimKey(req: Request) {
    const key = req.headers[IDEMPOTENCY_KEY_HEADER] as string;
    const user = req.user;

    if (!user) {
      throw new UnauthorizedException('You are unauthorized to claim this key');
    }

    if (typeof key !== 'string' || !isUUID(key)) {
      throw new BadRequestException('Invalid idempotency key');
    }

    const requestHashed = this.hashPayload(req.body);

    try {
      const created = await this.prisma.idempotencyKeys.create({
        data: {
          user_id: user.id,
          key,
          request_hash: requestHashed,
        },
      });

      return created;
    } catch (error) {
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.idempotencyKeys.findUnique({
          where: {
            user_id_key: {
              user_id: user.id,
              key,
            },
          },
        });

        if (!existing) {
          throw new BadRequestException('Idempotency key not found');
        }

        if (existing.request_hash !== requestHashed) {
          throw new ConflictException('Idempotency key payload mismatch');
        }

        if (existing.status === IdempotencyKeyStatus.PROCESSING) {
          throw new ConflictException('Idempotency key is still processing');
        }

        return existing;
      }
      throw error;
    }
  }

  async completeKey(req: Request, body: CompleteKeyDto) {
    const { key, responseCode, responseBody } = body;
    const userId = req?.user?.id as string;
    if (!userId) {
      throw new UnauthorizedException(
        'You are unauthorized to complete this key',
      );
    }
    const updated = await this.prisma.idempotencyKeys.update({
      where: {
        user_id_key: {
          user_id: userId,
          key,
        },
      },
      data: {
        status: IdempotencyKeyStatus.COMPLETED,
        ...(responseCode && { response_code: Number(responseCode) }),
        response_body: JSON.stringify(responseBody),
      },
    });

    return updated;
  }
}
