import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWalletDto } from './dto/createWallet.dto';
import { Prisma, WalletStatus } from 'generated/prisma/client';
import { Request } from 'express';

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
        id: id,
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
      balance: new Prisma.Decimal(0),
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
}
