import { Module } from '@nestjs/common';
import { ForeignExchangeController } from './foreignExchange.controller';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ForeignExchangeService } from './foreignExchange.service';

@Module({
  controllers: [ForeignExchangeController],
  imports: [
    PrismaModule,
    AuthModule,
    // CacheModule.registerAsync({
    //   useFactory: (configService: ConfigService) => ({
    //     stores: [
    //       createKeyv(
    //         configService.get<string>('redis://localhost:6379') as string,
    //       ),
    //     ],
    //     ttl: 10000,
    //   }),
    // }),
  ],
  providers: [ForeignExchangeService],
})
export class ForeignExchangeModule {}
