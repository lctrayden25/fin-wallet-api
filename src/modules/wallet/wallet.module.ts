import { Module } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { IdempotencyModule } from '../idempotency/idempotency.module';

@Module({
  controllers: [WalletController],
  providers: [WalletService],
  imports: [PrismaModule, AuthModule, IdempotencyModule],
})
export class WalletModule {}
