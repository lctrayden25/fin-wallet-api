import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  CreateWalletRequestDto,
  CreateWalletResponseDto,
} from './dto/createWallet.dto';
import {
  Direction,
  IdempotencyKeyStatus,
  Prisma,
  TransactionStatus,
  TransactionType,
  WalletStatus,
} from 'generated/prisma/client';
import { Request } from 'express';
import {
  DepositToWalletRequestDto,
  DepositToWalletResponseDto,
} from './dto/depositToWallet.dto';
import Decimal from 'decimal.js';
import {
  WithdrawFromWalletRequestDto,
  WithdrawFromWalletResponseDto,
} from './dto/withdrawFromWallet.dto';
import {
  CreateTransferRequestDto,
  CreateTransferResponseDto,
} from './dto/createTransfer.dto';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { ApiCode } from 'src/common/utils/apiCode';

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotencyService: IdempotencyService,
  ) {
    console.log('WalletService constructor');
  }

  async getMyWallets(req: Request) {
    const user = req.user;
    if (!user?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to access this resource',
        requestId: req.requestId,
      });
    }

    const wallets = await this.prisma.wallets.findMany({
      where: {
        user_id: user.id,
      },
    });

    return wallets;
  }

  async getWalletsByUserId(userId: string, req: Request) {
    if (req.user?.id !== userId) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to view wallets for this user',
        requestId: req.requestId,
      });
    }

    return await this.prisma.wallets.findMany({
      where: {
        user_id: userId,
      },
    });
  }

  async getWalletById(id: string, req: Request) {
    if (!req.user?.id) {
      throw new ForbiddenException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to access this resource',
        requestId: req.requestId,
      });
    }

    const wallet = await this.prisma.wallets.findUnique({
      where: {
        id,
      },
    });

    if (!wallet || wallet.user_id !== req.user.id) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_NOT_FOUND,
        message: 'Wallet not found',
        requestId: req.requestId,
      });
    }

    return wallet;
  }

  async createWallet(
    body: CreateWalletRequestDto,
    req: Request,
  ): Promise<CreateWalletResponseDto> {
    const { currency } = body;

    const loggedInUser = req.user;
    if (!loggedInUser?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to create a wallet for this user',
        requestId: req.requestId,
      });
    }

    const findExistingWalletWithCurrency = await this.prisma.wallets.findUnique(
      {
        where: {
          user_id_currency_unique: {
            user_id: loggedInUser?.id,
            currency: currency,
          },
        },
      },
    );

    if (findExistingWalletWithCurrency) {
      throw new ConflictException({
        apiCode: ApiCode.WALLET_CURRENCY_ALREADY_EXISTS,
        message: 'Wallet with this currency already exists',
        requestId: req.requestId,
      });
    }

    const newWalletData: Prisma.WalletsCreateInput = {
      currency: currency,
      balance: new Decimal('0'),
      status: WalletStatus.ACTIVE,
      user: {
        connect: {
          id: loggedInUser?.id,
        },
      },
    };

    const newWallet = await this.prisma.wallets.create({
      data: newWalletData,
    });

    return {
      id: newWallet.id,
      user_id: newWallet.user_id,
      currency: newWallet.currency,
      balance: newWallet.balance.toString(),
      status: newWallet.status,
    };
  }

  async depositToWallet(
    id: string,
    body: DepositToWalletRequestDto,
    req: Request,
  ): Promise<DepositToWalletResponseDto | string> {
    if (!req.user?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to deposit to this wallet',
        requestId: req.requestId,
      });
    }

    const foundWallet = await this.getWalletById(id, req);

    if (!foundWallet) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_NOT_FOUND,
        message: 'Wallet not found',
        requestId: req.requestId,
      });
    }

    const { amount } = body;
    const parsedAmount = new Decimal(amount);

    if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
      throw new BadRequestException({
        apiCode: ApiCode.WALLET_INVALID_AMOUNT,
        message: 'Invalid amount',
        requestId: req.requestId,
      });
    }

    const claimed = await this.idempotencyService.claimKey(req);

    if (claimed.status === IdempotencyKeyStatus.COMPLETED) {
      return this.idempotencyService.claimResult(claimed) as string;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id from "Wallets" WHERE id = ${foundWallet.id} FOR UPDATE`;

      const walletResult = await tx.wallets.updateMany({
        where: {
          id: foundWallet.id,
          status: WalletStatus.ACTIVE,
        },
        data: {
          balance: {
            increment: parsedAmount,
          },
        },
      });

      if (walletResult.count !== 1) {
        await tx.transactions.create({
          data: {
            type: TransactionType.DEPOSIT,
            amount: parsedAmount,
            fee_amount: new Decimal('0'),
            source_wallet_id: foundWallet.id,
            status: TransactionStatus.FAILED,
            failure_reason: '',
          },
        });

        const errorBody = {
          failed: true,
          apiCode: ApiCode.WALLET_FAILED_TO_UPDATE_BALANCE,
          message: 'Failed to update wallet balance',
          requestId: req.requestId,
        };

        await this.idempotencyService.completeKey(
          req,
          {
            key: claimed.key,
            responseBody: errorBody,
          },
          tx,
        );

        return errorBody;
      }

      const transactionResult = await tx.transactions.create({
        data: {
          type: TransactionType.DEPOSIT,
          amount: parsedAmount,
          fee_amount: new Decimal('0'),
          target_wallet_id: foundWallet.id,
          status: TransactionStatus.SUCCEEDED,
        },
      });

      await tx.ledgerEntries.create({
        data: {
          wallet_id: foundWallet.id,
          direction: Direction.CREDIT,
          amount: parsedAmount,
          currency: foundWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      const payload = {
        id: transactionResult.id,
        sourceWalletId: foundWallet.id,
        status: TransactionStatus.SUCCEEDED,
        amount: parsedAmount.toString(),
        currency: foundWallet.currency,
        requestId: req.requestId,
      };

      await this.idempotencyService.completeKey(
        req,
        {
          key: claimed.key,
          responseBody: payload,
        },
        tx,
      );

      return payload;
    });

    if ('failed' in result) {
      throw new BadRequestException(result);
    }

    return result;
  }

  async withdrawFromWallet(
    id: string,
    body: WithdrawFromWalletRequestDto,
    req: Request,
  ): Promise<WithdrawFromWalletResponseDto> {
    if (!req.user?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to withdraw from this wallet',
        requestId: req.requestId,
      });
    }

    const foundWallet = await this.getWalletById(id, req);
    if (!foundWallet) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_NOT_FOUND,
        message: 'Wallet not found',
        requestId: req.requestId,
      });
    }

    const { amount } = body;
    const parsedAmount = new Decimal(amount);

    if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
      throw new BadRequestException({
        apiCode: ApiCode.WALLET_INVALID_AMOUNT,
        message: 'Invalid amount',
        requestId: req.requestId,
      });
    }

    const claimed = await this.idempotencyService.claimKey(req);

    if (claimed.status === IdempotencyKeyStatus.COMPLETED) {
      return this.idempotencyService.claimResult(
        claimed,
      ) as WithdrawFromWalletResponseDto;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id from "Wallets" WHERE id = ${foundWallet.id} FOR UPDATE`;

      const walletResult = await tx.wallets.updateMany({
        where: {
          id: foundWallet.id,
          balance: {
            gte: parsedAmount,
          },
          status: WalletStatus.ACTIVE,
        },
        data: {
          balance: {
            decrement: parsedAmount,
          },
        },
      });

      if (walletResult.count !== 1) {
        // throw new BadRequestException('Failed to update wallet balance');
        await tx.transactions.create({
          data: {
            type: TransactionType.WITHDRAWAL,
            amount: parsedAmount,
            fee_amount: new Decimal('0'),
            source_wallet_id: foundWallet.id,
            status: TransactionStatus.FAILED,
            failure_reason: '',
          },
        });

        const errorBody = {
          failed: true,
          apiCode: ApiCode.WALLET_FAILED_TO_UPDATE_BALANCE,
          message: 'Failed to update wallet balance',
          requestId: req.requestId,
        };

        await this.idempotencyService.completeKey(
          req,
          {
            key: claimed.key,
            responseBody: errorBody,
          },
          tx,
        );

        return errorBody;
      }

      const transactionResult = await tx.transactions.create({
        data: {
          type: TransactionType.WITHDRAWAL,
          amount: parsedAmount,
          fee_amount: new Decimal('0'),
          source_wallet_id: foundWallet.id,
          status: TransactionStatus.SUCCEEDED,
        },
      });

      await tx.ledgerEntries.create({
        data: {
          wallet_id: foundWallet.id,
          direction: Direction.DEBIT,
          amount: parsedAmount,
          currency: foundWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      // return { walletResult, transactionResult, ledgerEntryResult };
      const payload = {
        id: transactionResult.id,
        sourceWalletId: foundWallet.id,
        status: TransactionStatus.SUCCEEDED,
        amount: parsedAmount.toString(),
        currency: foundWallet.currency,
        requestId: req.requestId,
      };

      await this.idempotencyService.completeKey(
        req,
        {
          key: claimed.key,
          responseBody: payload,
        },
        tx,
      );

      return payload;
    });

    if ('failed' in result) {
      throw new BadRequestException(result);
    }

    return result;
  }

  async createTransfer(
    id: string,
    body: CreateTransferRequestDto,
    req: Request,
  ): Promise<CreateTransferResponseDto> {
    const { amount, targetWalletId } = body;

    if (!req.user?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to transfer money',
        requestId: req.requestId,
      });
    }

    if (id === targetWalletId) {
      throw new BadRequestException({
        apiCode: ApiCode.WALLET_INVALID_TRANSFER,
        message: 'You cannot transfer to the same wallet',
        requestId: req.requestId,
      });
    }

    const foundSourceWallet = await this.getWalletById(id, req);
    if (!foundSourceWallet) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_INVALID_TRANSFER,
        message: 'You cannot transfer money from this wallet',
        requestId: req.requestId,
      });
    }

    const foundTargetWallet = await this.prisma.wallets.findUnique({
      where: {
        id: targetWalletId,
        status: WalletStatus.ACTIVE,
        currency: foundSourceWallet.currency,
      },
      select: {
        id: true,
        currency: true,
      },
    });

    if (!foundTargetWallet || !foundTargetWallet.id) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_INVALID_TRANSFER,
        message: 'You cannot transfer money to this wallet',
        requestId: req.requestId,
      });
    }

    if (foundSourceWallet.currency !== foundTargetWallet.currency) {
      throw new BadRequestException({
        apiCode: ApiCode.WALLET_INVALID_TRANSFER,
        message: 'You cannot transfer money to a different currency',
        requestId: req.requestId,
      });
    }

    const parsedAmount = new Decimal(amount);

    if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
      throw new BadRequestException({
        apiCode: ApiCode.WALLET_INVALID_AMOUNT,
        message: 'Invalid amount',
        requestId: req.requestId,
      });
    }

    const claimed = await this.idempotencyService.claimKey(req);

    if (claimed.status === IdempotencyKeyStatus.COMPLETED) {
      return this.idempotencyService.claimResult(
        claimed,
      ) as CreateTransferResponseDto;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id from "Wallets" where id  IN (${id}, ${targetWalletId}) ORDER BY id FOR UPDATE`;

      const sourceWalletResult = await tx.wallets.updateMany({
        where: {
          id: foundSourceWallet.id,
          status: WalletStatus.ACTIVE,
          balance: {
            gte: parsedAmount,
          },
          currency: foundSourceWallet.currency,
        },
        data: {
          balance: {
            decrement: parsedAmount,
          },
        },
      });

      if (sourceWalletResult.count !== 1) {
        await tx.transactions.create({
          data: {
            type: TransactionType.TRANSFER,
            amount: parsedAmount,
            fee_amount: new Decimal('0'),
            source_wallet_id: foundSourceWallet.id,
            target_wallet_id: foundTargetWallet.id,
            status: TransactionStatus.FAILED,
            failure_reason: 'Insufficient balance',
          },
        });

        const errorBody = {
          failed: true,
          apiCode: ApiCode.WALLET_INVALID_TRANSFER,
          message: 'Failed to transfer money from this wallet',
          requestId: req.requestId,
        };

        await this.idempotencyService.completeKey(
          req,
          {
            key: claimed.key,
            responseBody: errorBody,
          },
          tx,
        );

        return errorBody;
      }

      const targetWalletResult = await tx.wallets.updateMany({
        where: {
          id: foundTargetWallet.id,
          status: WalletStatus.ACTIVE,
          currency: foundTargetWallet.currency,
        },
        data: {
          balance: {
            increment: parsedAmount,
          },
        },
      });

      if (targetWalletResult.count !== 1) {
        await tx.wallets.update({
          where: { id: foundSourceWallet.id },
          data: {
            balance: { increment: parsedAmount },
          },
        });

        await tx.transactions.create({
          data: {
            type: TransactionType.TRANSFER,
            amount: parsedAmount,
            fee_amount: new Decimal('0'),
            source_wallet_id: foundSourceWallet.id,
            target_wallet_id: foundTargetWallet.id,
            status: TransactionStatus.FAILED,
            failure_reason: 'Target wallet is not active',
          },
        });

        const errorBody = {
          failed: true,
          apiCode: ApiCode.WALLET_INVALID_TRANSFER,
          message: 'You cannot transfer money to this wallet',
          requestId: req.requestId,
        };

        await this.idempotencyService.completeKey(
          req,
          {
            key: claimed.key,
            responseBody: errorBody,
          },
          tx,
        );

        return errorBody;
      }

      const transactionResult = await tx.transactions.create({
        data: {
          type: TransactionType.TRANSFER,
          amount: parsedAmount,
          source_wallet_id: foundSourceWallet.id,
          target_wallet_id: foundTargetWallet.id,
          status: TransactionStatus.SUCCEEDED,
          fee_amount: new Decimal('0'),
        },
      });

      await tx.ledgerEntries.create({
        data: {
          wallet_id: foundSourceWallet.id,
          direction: Direction.DEBIT,
          amount: parsedAmount,
          currency: foundSourceWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      await tx.ledgerEntries.create({
        data: {
          wallet_id: foundTargetWallet.id,
          direction: Direction.CREDIT,
          amount: parsedAmount,
          currency: foundTargetWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      const payload = {
        id: transactionResult.id,
        sourceWalletId: id,
        targetWalletId: targetWalletId,
        status: TransactionStatus.SUCCEEDED,
        amount: parsedAmount.toString(),
        currency: foundSourceWallet.currency,
        requestId: req.requestId,
      };

      await this.idempotencyService.completeKey(
        req,
        {
          key: claimed.key,
          responseBody: payload,
        },
        tx,
      );

      return payload;
    });

    if ('failed' in result) {
      throw new BadRequestException(result);
    }

    return result;
  }

  async recomputeWalletBalance(walletId: string, req: Request) {
    const user = req.user;
    if (!user?.id) {
      throw new UnauthorizedException({
        apiCode: ApiCode.AUTH_UNAUTHORIZED,
        message: 'You are not authorized to recompute wallet balance',
        requestId: req.requestId,
      });
    }

    const foundWallet = await this.getWalletById(walletId, req);
    if (!foundWallet) {
      throw new NotFoundException({
        apiCode: ApiCode.WALLET_NOT_FOUND,
        message: 'Wallet not found',
        requestId: req.requestId,
      });
    }

    const cachedBalance = new Decimal(foundWallet.balance ?? 0);
    const ledgerCreditBalance = await this.prisma.ledgerEntries.aggregate({
      where: {
        wallet_id: foundWallet.id,
        direction: Direction.CREDIT,
      },
      _sum: {
        amount: true,
      },
    });
    const ledgerDebitBalance = await this.prisma.ledgerEntries.aggregate({
      where: {
        wallet_id: foundWallet.id,
        direction: Direction.DEBIT,
      },
      _sum: {
        amount: true,
      },
    });

    const ledgerTotalBalance = new Decimal(
      ledgerCreditBalance._sum.amount ?? 0,
    ).minus(ledgerDebitBalance._sum.amount ?? 0);

    return {
      walletId,
      cachedBalance: cachedBalance.toString(),
      ledgerTotalBalance: ledgerTotalBalance.toString(),
      isMatch: cachedBalance.equals(ledgerTotalBalance),
    };
  }
}
