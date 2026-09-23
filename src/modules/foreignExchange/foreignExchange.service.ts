import { BadRequestException, Injectable } from '@nestjs/common';
import { GetFxQuoteDto } from './dto/getFxQuote.dto';
import type { Request } from 'express';
import { PrismaService } from 'src/prisma/prisma.service';
import { ApiCode } from 'src/common/utils/apiCode';
import Decimal from 'decimal.js';
import { ConfigService } from '@nestjs/config';
// import { Currency } from 'generated/prisma/enums';
// import { CACHE_MANAGER } from '@nestjs/cache-manager';

// const RATE_CACHE_KEY_PREFIX = 'fx_rate:';
// const RATE_CACHE_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class ForeignExchangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    // @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    console.log({ configService: configService.get('REDIS_URL') as string });
  }

  testing() {
    return 'testing';
  }

  //   private async getCurrencyRate(
  //     baseCurrency: Currency,
  //     quoteCurrency: Currency,
  //     req: Request,
  //   ) {
  //     const cacheKey = `${RATE_CACHE_KEY_PREFIX}${baseCurrency}`;
  //     // const cached = await
  //   }

  // eslint-disable-next-line @typescript-eslint/require-await
  async getFxQuote(query: GetFxQuoteDto, req: Request) {
    const requestId = req.requestId;
    const { baseCurrency, quoteCurrency, amount } = query;

    if (baseCurrency === quoteCurrency) {
      throw new BadRequestException({
        apiCode: ApiCode.FX_INVALID_PAIR,
        message: 'Invalid currency pair',
        requestId,
      });
    }

    let parsedAmount: Decimal | undefined;
    if (amount !== undefined) {
      parsedAmount = new Decimal(amount);
      if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_INVALID_AMOUNT,
          message: 'Invalid amount',
          requestId,
        });
      }
    }

    // pending to get the rate from the cache
  }
}
