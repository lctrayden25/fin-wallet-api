import { Module } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  controllers: [WalletController],
  providers: [WalletService],
  imports: [PrismaModule, AuthModule],
})
export class WalletModule {}
