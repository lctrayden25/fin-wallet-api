import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWalletDto } from './dto/createWallet.dto';
import {
  Direction,
  Prisma,
  TransactionStatus,
  TransactionType,
  WalletStatus,
} from 'generated/prisma/client';
import { Request } from 'express';
import { DepositToWalletDto } from './dto/depositToWallet.dto';
import Decimal from 'decimal.js';
import { WithdrawFromWalletDto } from './dto/withdrawFromWallet.dto';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}
  // async getWallets() {
  //   return await this.prisma.wallets.findMany();
  // }

  async getWalletsByUserId(userId: string, req: Request) {
    if (req.user?.id !== userId) {
      throw new UnauthorizedException(
        'You are not authorized to view wallets for this user',
      );
    }

    return await this.prisma.wallets.findMany({
      where: {
        user_id: userId,
      },
    });
  }

  async getWalletById(id: string, req: Request) {
    if (!req.user?.id) {
      throw new ForbiddenException(
        'You are not authorized to access this resource',
      );
    }

    const wallet = await this.prisma.wallets.findUnique({
      where: {
        id,
      },
    });

    if (!wallet || wallet.user_id !== req.user.id) {
      throw new NotFoundException('Wallet not found');
    }

    return wallet;
  }

  async createWallet(body: CreateWalletDto, req: Request) {
    const { currency } = body;

    const loggedInUser = req.user;
    if (!loggedInUser?.id) {
      throw new UnauthorizedException(
        'You are not authorized to create a wallet for this user',
      );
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
      throw new ConflictException('Wallet with this currency already exists');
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

    return { newWallet };
  }

  async depositToWallet(id: string, body: DepositToWalletDto, req: Request) {
    if (!req.user?.id) {
      throw new UnauthorizedException(
        'You are not authorized to deposit to this wallet',
      );
    }

    const foundWallet = await this.getWalletById(id, req);

    if (!foundWallet) {
      throw new NotFoundException('Wallet not found');
    }

    const { amount } = body;
    const parsedAmount = new Decimal(amount);

    if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
      throw new BadRequestException('Invalid amount');
    }

    const result = await this.prisma.$transaction(async (tx) => {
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
        throw new BadRequestException('Failed to update wallet balance');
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

      const ledgerEntryResult = await tx.ledgerEntries.create({
        data: {
          wallet_id: foundWallet.id,
          direction: Direction.CREDIT,
          amount: parsedAmount,
          currency: foundWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      return { walletResult, transactionResult, ledgerEntryResult };
    });

    return { message: 'Deposit successful', result };
  }

  async withdrawFromWallet(
    id: string,
    body: WithdrawFromWalletDto,
    req: Request,
  ) {
    if (!req.user?.id) {
      throw new UnauthorizedException(
        'You are not authorized to withdraw from this wallet',
      );
    }
    const foundWallet = await this.getWalletById(id, req);
    if (!foundWallet) {
      throw new NotFoundException('Wallet not found');
    }

    const { amount } = body;
    const parsedAmount = new Decimal(amount);

    if (parsedAmount.lte(0) || parsedAmount.isNaN()) {
      throw new BadRequestException('Invalid amount');
    }

    const result = await this.prisma.$transaction(async (tx) => {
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
        throw new BadRequestException('Failed to update wallet balance');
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

      const ledgerEntryResult = await tx.ledgerEntries.create({
        data: {
          wallet_id: foundWallet.id,
          direction: Direction.DEBIT,
          amount: parsedAmount,
          currency: foundWallet.currency,
          transaction_id: transactionResult.id,
        },
      });

      return { walletResult, transactionResult, ledgerEntryResult };
    });

    return { message: 'Withdrawal successful', result };
  }
}
