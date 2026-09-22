import { Test, TestingModule } from '@nestjs/testing';
import { HttpStatus, INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { AppModule } from 'src/app.module';
import request from 'supertest';
import Decimal from 'decimal.js';
import { Currency, TransactionStatus } from 'generated/prisma/enums';
import { LoginResponseDto } from 'src/modules/auth/dto/login.dto';
import { DepositToWalletResponseDto } from 'src/modules/wallet/dto/depositToWallet.dto';
import { WithdrawFromWalletResponseDto } from 'src/modules/wallet/dto/withdrawFromWallet.dto';
import { CreateTransferResponseDto } from 'src/modules/wallet/dto/createTransfer.dto';
import { CreateWalletResponseDto } from 'src/modules/wallet/dto/createWallet.dto';
import { ApiCode } from 'src/common/utils/apiCode';
import { IDEMPOTENCY_KEY_HEADER } from 'src/common/utils/constants';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXISTING_USER = {
  email: 'rayden1@gmail.com',
  password: 'password123',
};

type WalletRow = { id: string; currency: Currency; balance: string };

describe('WalletController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  const server = () => request(app.getHttpServer());

  async function login(email = EXISTING_USER.email) {
    const response = await server()
      .post('/auth/login')
      .send({
        email,
        password: EXISTING_USER.password,
      })
      .expect(HttpStatus.OK);

    const accessToken = (response.body as LoginResponseDto).accessToken;
    return { Authorization: `Bearer ${accessToken}` };
  }

  async function findHkdWallet(auth: { Authorization: string }) {
    const response = await server()
      .get('/wallet')
      .set(auth)
      .expect(HttpStatus.OK);
    const wallets = Array.isArray(response.body)
      ? (response.body as WalletRow[])
      : [];
    const wallet = wallets.find((row) => row.currency === Currency.HKD);
    expect(wallet?.id).toMatch(UUID);
    return wallet as WalletRow;
  }

  async function getWallet(auth: { Authorization: string }, walletId: string) {
    const response = await server()
      .get(`/wallet/${walletId}`)
      .set(auth)
      .expect(HttpStatus.OK);
    return response.body as WalletRow;
  }

  it('deposits to wallet', async () => {
    const auth = await login();
    const wallet = await findHkdWallet(auth);
    const idempotencyKey = crypto.randomUUID();

    const deposit = await server()
      .post(`/wallet/${wallet.id}/deposits`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .send({
        amount: '100',
      })
      .expect(HttpStatus.CREATED);

    const body = deposit.body as DepositToWalletResponseDto;

    expect(body).toMatchObject({
      sourceWalletId: wallet.id,
      status: TransactionStatus.SUCCEEDED,
      amount: '100',
      currency: Currency.HKD,
    });
    expect(body.id).toMatch(UUID);
    expect(body.requestId).toMatch(UUID);
  });

  it('withdrawals from wallet', async () => {
    const auth = await login();
    const wallet = await findHkdWallet(auth);
    const idempotencyKey = crypto.randomUUID();

    const withdrawal = await server()
      .post(`/wallet/${wallet.id}/withdrawals`)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .set(auth)
      .send({
        amount: '10',
      })
      .expect(HttpStatus.CREATED);

    const body = withdrawal.body as WithdrawFromWalletResponseDto;

    expect(body).toMatchObject({
      sourceWalletId: wallet.id,
      status: TransactionStatus.SUCCEEDED,
      amount: '10',
      currency: Currency.HKD,
    });
    expect(body.id).toMatch(UUID);
    expect(body.requestId).toMatch(UUID);
  });

  it('transfers between wallets', async () => {
    const sourceAuth = await login();
    const sourceWallet = await findHkdWallet(sourceAuth);
    const sourceBefore = await getWallet(sourceAuth, sourceWallet.id);

    const destEmail = `e2e-${crypto.randomUUID()}@gmail.com`;
    await server()
      .post('/auth/register')
      .send({
        email: destEmail,
        password: EXISTING_USER.password,
      })
      .expect(HttpStatus.CREATED);

    const destAuth = await login(destEmail);
    const created = await server()
      .post('/wallet')
      .set(destAuth)
      .send({ currency: Currency.HKD })
      .expect(HttpStatus.CREATED);
    const destWallet = created.body as CreateWalletResponseDto;

    const transfer = await server()
      .post(`/wallet/${sourceWallet.id}/transfers`)
      .set(sourceAuth)
      .set(IDEMPOTENCY_KEY_HEADER, crypto.randomUUID())
      .send({
        amount: '1',
        targetWalletId: destWallet.id,
      })
      .expect(HttpStatus.CREATED);

    const body = transfer.body as CreateTransferResponseDto;
    expect(body).toMatchObject({
      sourceWalletId: sourceWallet.id,
      targetWalletId: destWallet.id,
      status: TransactionStatus.SUCCEEDED,
      amount: '1',
      currency: Currency.HKD,
    });
    expect(body.id).toMatch(UUID);
    expect(body.requestId).toMatch(UUID);

    const sourceAfter = await getWallet(sourceAuth, sourceWallet.id);
    const destAfter = await getWallet(destAuth, destWallet.id);
    expect(
      new Decimal(sourceBefore.balance).minus(sourceAfter.balance).toString(),
    ).toBe('1');
    expect(new Decimal(destAfter.balance).toString()).toBe('1');

    const sourceRecompute = await server()
      .get(`/wallet/${sourceWallet.id}/recompute-balance`)
      .set(sourceAuth)
      .expect(HttpStatus.OK);
    const destRecompute = await server()
      .get(`/wallet/${destWallet.id}/recompute-balance`)
      .set(destAuth)
      .expect(HttpStatus.OK);

    expect(sourceRecompute.body).toMatchObject({
      walletId: sourceWallet.id,
      isMatch: true,
    });
    expect(destRecompute.body).toMatchObject({
      walletId: destWallet.id,
      isMatch: true,
    });
  });

  it('replays a completed deposit for the same idempotency key', async () => {
    const auth = await login();
    const wallet = await findHkdWallet(auth);
    const before = await getWallet(auth, wallet.id);
    const idempotencyKey = crypto.randomUUID();
    const payload = { amount: '5' };

    const first = await server()
      .post(`/wallet/${wallet.id}/deposits`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .send(payload)
      .expect(HttpStatus.CREATED);

    const second = await server()
      .post(`/wallet/${wallet.id}/deposits`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .send(payload)
      .expect(HttpStatus.CREATED);

    const firstBody = first.body as DepositToWalletResponseDto;
    const secondBody = second.body as DepositToWalletResponseDto;
    expect(secondBody.id).toBe(firstBody.id);
    expect(secondBody).toMatchObject({
      sourceWalletId: wallet.id,
      status: TransactionStatus.SUCCEEDED,
      amount: '5',
      currency: Currency.HKD,
    });

    const after = await getWallet(auth, wallet.id);
    expect(new Decimal(after.balance).minus(before.balance).toString()).toBe(
      '5',
    );
  });

  it('rejects the same idempotency key with a different payload', async () => {
    const auth = await login();
    const wallet = await findHkdWallet(auth);
    const idempotencyKey = crypto.randomUUID();

    await server()
      .post(`/wallet/${wallet.id}/deposits`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .send({ amount: '5' })
      .expect(HttpStatus.CREATED);

    const mismatch = await server()
      .post(`/wallet/${wallet.id}/deposits`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, idempotencyKey)
      .send({ amount: '6' })
      .expect(HttpStatus.CONFLICT);

    expect(mismatch.body).toMatchObject({
      apiCode: ApiCode.IDEMPOTENCY_KEY_PAYLOAD_MISMATCH,
    });
  });

  it('rejects transferring to the same wallet', async () => {
    const auth = await login();
    const wallet = await findHkdWallet(auth);

    const response = await server()
      .post(`/wallet/${wallet.id}/transfers`)
      .set(auth)
      .set(IDEMPOTENCY_KEY_HEADER, crypto.randomUUID())
      .send({
        amount: '1',
        targetWalletId: wallet.id,
      })
      .expect(HttpStatus.BAD_REQUEST);

    expect(response.body).toMatchObject({
      apiCode: ApiCode.WALLET_INVALID_TRANSFER,
    });
  });

  afterAll(async () => {
    console.log('WalletController (e2e) tests completed');
    await app.close();
  });
});
