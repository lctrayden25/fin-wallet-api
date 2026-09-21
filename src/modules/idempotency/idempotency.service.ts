import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
// import { ClaimKeyDto } from './dto/claimKey.dto';
import { Request } from 'express';
import { validate as isUUID } from 'uuid';
import { createHash } from 'crypto';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/wasm-compiler-edge';
import { IdempotencyKeyStatus } from 'generated/prisma/enums';
import { CompleteKeyRequestDto } from './dto/completeKey.dto';
import { IDEMPOTENCY_KEY_HEADER } from 'src/common/utils/constants';
import { ApiCode } from 'src/common/utils/apiCode';
import { Prisma } from 'generated/prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {
    console.log('IdempotencyService constructor');
  }

  private readonly logger = new Logger(IdempotencyService.name);

  hashPayload(payload: {
    body: unknown;
    method: string;
    path: string;
  }): string {
    return createHash('sha256')
      .update(JSON.stringify(payload ?? {}))
      .digest('hex');
  }

  claimResult(claimed: unknown) {
    const stored = (claimed as { response_body: string }).response_body;
    const parsed: unknown =
      typeof stored === 'string' ? (JSON.parse(stored) as unknown) : stored;

    if (parsed !== null && typeof parsed === 'object' && 'apiCode' in parsed) {
      throw new BadRequestException(parsed);
    }

    return parsed;
  }

  async claimKey(req: Request) {
    const key = req.headers[IDEMPOTENCY_KEY_HEADER] as string;
    const user = req.user;

    if (!user) {
      throw new UnauthorizedException('You are unauthorized to claim this key');
    }

    if (typeof key !== 'string' || !isUUID(key)) {
      throw new BadRequestException({
        apiCode: ApiCode.IDEMPOTENCY_KEY_INVALID,
        message: 'Invalid idempotency key',
        requestId: req.requestId,
      });
    }

    const requestHashed = this.hashPayload({
      body: req.body,
      method: req.method,
      path: req.path,
    });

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
          throw new BadRequestException({
            apiCode: ApiCode.IDEMPOTENCY_KEY_NOT_FOUND,
            message: 'Idempotency key not found',
            requestId: req.requestId,
          });
        }

        if (existing.request_hash !== requestHashed) {
          throw new ConflictException({
            apiCode: ApiCode.IDEMPOTENCY_KEY_PAYLOAD_MISMATCH,
            message: 'Idempotency key payload mismatch',
            status: existing.status,
            key: existing.key,
            requestId: req.requestId,
          });
        }

        if (existing.status === IdempotencyKeyStatus.PROCESSING) {
          throw new ConflictException({
            apiCode: ApiCode.IDEMPOTENCY_KEY_PROCESSING,
            message: 'Idempotency key is still processing',
            status: existing.status,
            key: existing.key,
            requestId: req.requestId,
          });
        }

        return existing;
      }
      throw error;
    }
  }

  async completeKey(
    req: Request,
    body: CompleteKeyRequestDto,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const { key, responseCode, responseBody } = body;
    const userId = req?.user?.id as string;
    if (!userId) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are unauthorized to complete this key',
        requestId: req.requestId,
      });
    }
    const updated = await db.idempotencyKeys.update({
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

  @Cron(CronExpression.EVERY_DAY_AT_1AM, {
    name: 'deleteCompletedKeys',
    timeZone: 'Asia/Hong_Kong',
  })
  async deleteCompletedKeysCronJob() {
    try {
      const result = await this.prisma.idempotencyKeys.deleteMany({
        where: {
          status: IdempotencyKeyStatus.COMPLETED,
          created_at: {
            lte: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7), // 7 days
          },
        },
      });

      const logging = {
        message: 'deleteCompletedKeys cron job executed',
        count: result.count,
        deletedAt: new Date().toISOString(),
      };

      return this.logger.log(logging);
    } catch (error) {
      this.logger.error(error);
      throw error;
    }
  }
}
