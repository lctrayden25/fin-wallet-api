import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWalletDto } from './dto/createWallet.dto';
import { Prisma } from 'generated/prisma/client';
import { Request } from 'express';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getWallets() {
    return await this.prisma.wallets.findMany();
  }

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

  async getWalletById(id: string) {
    const wallet = await this.prisma.wallets.findUniqueOrThrow({
      where: {
        id: id,
      },
    });

    return wallet;
  }

  async createWallet(body: CreateWalletDto, req: Request) {
    const { user_id, currency, balance } = body;

    const loggedInUser = req.user;
    if (loggedInUser?.id !== user_id) {
      throw new UnauthorizedException(
        'You are not authorized to create a wallet for this user',
      );
    }

    const findExistingWalletWithCurrency = await this.prisma.wallets.findUnique(
      {
        where: {
          user_id_currency_unique: {
            user_id: user_id,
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
      balance,
      user: {
        connect: {
          id: user_id,
        },
      },
    };

    const newWallet = await this.prisma.wallets.create({
      data: newWalletData,
    });

    return { newWallet };
  }
}
