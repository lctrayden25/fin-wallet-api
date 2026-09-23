import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './modules/auth/auth.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { WalletModule } from './modules/wallet/wallet.module';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { ScheduleModule } from '@nestjs/schedule';
import { ForeignExchangeModule } from './modules/foreignExchange/foreignExchange.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    IdempotencyModule,
    WalletModule,
    ForeignExchangeModule,

    // config, e.g environment variables
    ConfigModule.forRoot({ isGlobal: true }),

    // cron jobs
    ScheduleModule.forRoot(),

    // rate limiting
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 60000,
          limit: 100, // 10 requests per minute
        },
      ],
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
