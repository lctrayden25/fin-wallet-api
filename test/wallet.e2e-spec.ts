import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { AppModule } from 'src/app.module';
import request from 'supertest';
import { Currency, TransactionStatus } from 'generated/prisma/enums';
import { LoginResponseDto } from 'src/modules/auth/dto/login.dto';
import { DepositToWalletResponseDto } from 'src/modules/wallet/dto/depositToWallet.dto';

describe('WalletController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/wallet/:id/deposits (POST)', async () => {
    const email = 'rayden1@gmail.com';
    const server = request(app.getHttpServer());
    // await server
    //   .post('/auth/register')
    //   .send({
    //     email,
    //     password: 'password123',
    //   })
    //   .expect(201);

    const login = await server
      .post('/auth/login')
      .send({
        email,
        password: 'password123',
      })
      .expect(200);

    const accessToken = (login.body as LoginResponseDto).accessToken;
    const auth = { Authorization: `Bearer ${accessToken}` };

    const wallet = await server
      .get('/wallet')
      .set(auth)
      .send({
        currency: Currency.HKD,
      })
      .expect(200);

    const targetWallet = Array.isArray(wallet.body)
      ? (wallet.body as { currency: Currency; id: string }[]).find(
          (wallet) => wallet.currency === Currency.HKD,
        )
      : null;

    const walletId = targetWallet?.id;
    const idempotencyKey = crypto.randomUUID();

    const deposit = await server
      .post(`/wallet/${walletId}/deposits`)
      .set(auth)
      .set('x-idempotency-key', idempotencyKey)
      .send({
        amount: '100',
      })
      .expect(201);

    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const body = deposit.body as DepositToWalletResponseDto;

    expect(body).toMatchObject({
      sourceWalletId: walletId,
      status: TransactionStatus.SUCCEEDED,
      amount: '100',
      currency: Currency.HKD,
    });
    expect(body.id).toMatch(uuid);
    expect(body.requestId).toMatch(uuid);
  });

  afterAll(async () => {
    console.log('WalletController (e2e) tests completed');
    await app.close();
  });
});
