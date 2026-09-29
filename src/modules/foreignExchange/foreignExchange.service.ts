import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
// import { ApiCode } from 'src/common/utils/apiCode';
// import Decimal from 'decimal.js';
import { ConfigService } from '@nestjs/config';
import { GetFxQuoteDto } from './dto/getFxQuote.dto';
import type { Request } from 'express';
import { ApiCode } from 'src/common/utils/apiCode';
import Decimal from 'decimal.js';
import { Currency } from 'generated/prisma/enums';

const RATE_API_URL = 'https://api.exchangerate.fun/latest';
const RATE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const QUOTE_TTL_MS = 45 * 1000; // 45 seconds
const FEE_BPS = 0;

@Injectable()
export class ForeignExchangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    // console.log({ configService: configService.get('REDIS_URL') as string });
  }

  private readonly rateCache = new Map<
    string,
    { rate: Decimal; expiresAt: number }
  >();

  async getCurrencyRate(
    baseCurrency: Currency,
    quoteCurrency: Currency,
    requestId: string,
  ) {
    const cacheKey = `fx_rate:${baseCurrency}:${quoteCurrency}`;
    const cached = this.rateCache.get(cacheKey);
    const now = Date.now();

    if (cached && cached.expiresAt > now) {
      console.log('Cached rate found');
      return cached.rate;
    }

    const fetchRate = await fetch(`${RATE_API_URL}?base=${baseCurrency}`);
    const rateResponse = (await fetchRate.json()) as {
      base: string;
      rates: Record<string, number>;
      timestamp: number;
    };

    if (!rateResponse.rates[quoteCurrency]) {
      throw new BadRequestException({
        apiCode: ApiCode.FX_RATE_UNAVAILABLE,
        message: 'Quote currency not available',
        requestId,
      });
    }

    const rateData = {
      rate: new Decimal(rateResponse.rates[quoteCurrency]),
      expiresAt: now + RATE_CACHE_TTL_MS,
    };

    this.rateCache.set(cacheKey, rateData);

    console.log('Rate cached');
    return rateData.rate;
  }

  async getFxQuote(query: GetFxQuoteDto, req: Request) {
    const requestId = req.requestId;
    const { baseCurrency, quoteCurrency, amount } = query;

    if (baseCurrency === quoteCurrency) {
      throw new BadRequestException({
        apiCode: ApiCode.FX_INVALID_PAIR,
        message: 'Base and quote currencies cannot be the same',
        requestId,
      });
    }

    let parsedAmount: Decimal | undefined;
    if (amount !== undefined) {
      parsedAmount = new Decimal(amount);
      if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_INVALID_AMOUNT,
          message: 'Amount must be greater than 0',
          requestId,
        });
      }
    }

    const rate = await this.getCurrencyRate(
      baseCurrency,
      quoteCurrency,
      requestId,
    );

    const quote = await this.prisma.fxQuotes.create({
      data: {
        base_currency: baseCurrency,
        quote_currency: quoteCurrency,
        rate: rate.toFixed(4),
        fee_bps: FEE_BPS,
        expires_at: new Date(Date.now() + QUOTE_TTL_MS),
      },
    });

    const convertedAmount =
      parsedAmount !== undefined
        ? parsedAmount.mul(rate).toFixed(2)
        : undefined;

    return {
      id: quote.id,
      baseCurrency,
      quoteCurrency,
      rate: quote.rate.toFixed(4),
      feeBps: quote.fee_bps,
      expiresAt: quote.expires_at,
      amount: parsedAmount?.toFixed(),
      convertedAmount,
      requestId,
    };
  }
}
