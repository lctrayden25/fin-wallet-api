import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
// import { ApiCode } from 'src/common/utils/apiCode';
// import Decimal from 'decimal.js';
import { ConfigService } from '@nestjs/config';
import { GetFxQuoteDto, GetFxQuoteResponseDto } from './dto/getFxQuote.dto';
import type { Request } from 'express';
import { ApiCode } from 'src/common/utils/apiCode';
import Decimal from 'decimal.js';
import {
  Currency,
  Direction,
  TransactionStatus,
  TransactionType,
  WalletStatus,
} from 'generated/prisma/enums';
import { TransferFxDto, TransferFxResponseDto } from './dto/transferFx.dto';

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
    console.log({ configService: configService.get('REDIS_URL') as string });
  }

  private readonly rateCache = new Map<
    string,
    { rate: Decimal; expiresAt: number }
  >();

  async getCurrencyRate(
    baseCurrency: Currency,
    quoteCurrency: Currency,
    requestId: string,
  ): Promise<Decimal> {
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

  async getFxQuote(
    query: GetFxQuoteDto,
    req: Request,
  ): Promise<GetFxQuoteResponseDto> {
    const requestId = req.requestId;
    const { baseCurrency, quoteCurrency, amount } = query;

    if (baseCurrency === quoteCurrency) {
      throw new BadRequestException({
        apiCode: ApiCode.FX_INVALID_PAIR,
        message: 'Base and quote currencies cannot be the same',
        requestId,
      });
    }

    console.log('amount', amount);
    let parsedAmount: Decimal | undefined;
    if (amount === undefined) {
      parsedAmount = undefined;
      throw new BadRequestException({
        apiCode: ApiCode.FX_INVALID_AMOUNT,
        message: 'Amount is required',
        requestId,
      });
    } else {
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

  async transferFx(
    body: TransferFxDto,
    req: Request,
  ): Promise<TransferFxResponseDto | null> {
    const requestId = req.requestId;
    const { quoteId, amount, sourceWalletId, targetWalletId } = body;

    let parsedAmount: Decimal | undefined;
    if (amount === undefined) {
      throw new BadRequestException({
        apiCode: ApiCode.FX_INVALID_AMOUNT,
        message: 'Amount is required',
        requestId,
      });
    } else {
      parsedAmount = new Decimal(amount);
      if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_INVALID_AMOUNT,
          message: 'Amount must be greater than 0',
          requestId,
        });
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id from "FxQuotes" where id = ${quoteId} AND consumed_at is null AND expires_at > now() FOR UPDATE`;

      console.log('rows: ', rows);
      if (rows.length !== 1) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_QUOTE_NOT_FOUND,
          message: 'Quote not found or expired or already consumed',
          requestId,
        });
      }

      const quote = await tx.fxQuotes.findUnique({
        where: {
          id: quoteId,
        },
      });

      if (!quote) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_QUOTE_NOT_FOUND,
          message: 'Quote not found or expired or already consumed',
          requestId,
        });
      }

      // lock the wallets for update
      await tx.$queryRaw`SELECT id from "Wallets" where id in (${sourceWalletId}, ${targetWalletId}) ORDER BY id FOR UPDATE`;

      const sourceWallet = await tx.wallets.findUnique({
        where: {
          id: sourceWalletId,
        },
      });

      const targetWallet = await tx.wallets.findUnique({
        where: {
          id: targetWalletId,
        },
      });

      if (!sourceWallet || !targetWallet) {
        throw new BadRequestException({
          apiCode: ApiCode.WALLET_NOT_FOUND,
          message: 'Source or target wallet not found',
          requestId,
        });
      }

      if (sourceWallet.currency !== quote.base_currency) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_INVALID_PAIR,
          message: 'Source wallet currency does not match quote base currency',
          requestId,
        });
      }

      if (targetWallet.currency !== quote.quote_currency) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_INVALID_PAIR,
          message: 'Target wallet currency does not match quote quote currency',
          requestId,
        });
      }

      const debit = parsedAmount;
      const credit = debit.mul(new Decimal(quote.rate));
      const fee = debit.mul(new Decimal(FEE_BPS)).div(10000);

      const sourceWalletUpdate = await tx.wallets.updateMany({
        where: {
          id: sourceWalletId,
          status: WalletStatus.ACTIVE,
          currency: quote.base_currency,
          balance: {
            gte: debit,
          },
        },
        data: {
          balance: {
            decrement: debit,
          },
        },
      });

      if (sourceWalletUpdate.count !== 1) {
        throw new BadRequestException({
          apiCode: ApiCode.WALLET_NOT_FOUND,
          message: 'Source wallet not found',
          requestId,
        });
      }

      const targetWalletUpdate = await tx.wallets.updateMany({
        where: {
          id: targetWalletId,
          status: WalletStatus.ACTIVE,
          currency: quote.quote_currency,
        },
        data: {
          balance: {
            increment: credit,
          },
        },
      });

      if (targetWalletUpdate.count !== 1) {
        throw new BadRequestException({
          apiCode: ApiCode.WALLET_NOT_FOUND,
          message: 'Target wallet not found',
          requestId,
        });
      }

      const consumed = await tx.fxQuotes.updateMany({
        where: {
          id: quoteId,
          consumed_at: null,
          expires_at: {
            gt: new Date(),
          },
        },
        data: {
          consumed_at: new Date(),
        },
      });

      if (consumed.count !== 1) {
        throw new BadRequestException({
          apiCode: ApiCode.FX_QUOTE_NOT_FOUND,
          message: 'Quote not found or expired or already consumed',
          requestId,
        });
      }

      const exchangeTransaction = await tx.transactions.create({
        data: {
          type: TransactionType.FX_TRANSFER,
          status: TransactionStatus.SUCCEEDED,
          amount: debit,
          fx_quote_id: quoteId,
          fee_amount: fee,
          source_wallet_id: sourceWalletId,
          target_wallet_id: targetWalletId,
        },
      });

      // DEBIT from source wallet
      await tx.ledgerEntries.create({
        data: {
          transaction_id: exchangeTransaction.id,
          wallet_id: sourceWalletId,
          direction: Direction.DEBIT,
          amount: debit,
          currency: quote.base_currency,
        },
      });

      // CREDIT to target wallet
      await tx.ledgerEntries.create({
        data: {
          transaction_id: exchangeTransaction.id,
          wallet_id: targetWalletId,
          direction: Direction.CREDIT,
          amount: credit,
          currency: quote.quote_currency,
        },
      });

      return {
        quoteId,
        transactionId: exchangeTransaction.id,
        sourceWalletId,
        targetWalletId,
        amount: parsedAmount.toFixed(),
        convertedAmount: credit.toFixed(),
        fromCurrency: quote.base_currency,
        toCurrency: quote.quote_currency,
        status: exchangeTransaction.status,
        requestId,
      };
    });

    return result ?? null;
  }
}
