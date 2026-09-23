import { Module } from '@nestjs/common';
import { ForeignExchangeController } from './foreignExchange.controller';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ForeignExchangeService } from './foreignExchange.service';

@Module({
  controllers: [ForeignExchangeController],
  imports: [PrismaModule, AuthModule],
  providers: [ForeignExchangeService],
})
export class ForeignExchangeModule {}
