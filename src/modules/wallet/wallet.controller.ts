import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { WalletService } from './wallet.service';
import { AuthGuard } from '../auth/auth.guard';
import { CreateWalletRequestDto } from './dto/createWallet.dto';
import type { Request } from 'express';
import { DepositToWalletRequestDto } from './dto/depositToWallet.dto';
import { WithdrawFromWalletRequestDto } from './dto/withdrawFromWallet.dto';
import { CreateTransferRequestDto } from './dto/createTransfer.dto';

@Controller('wallet')
@UseGuards(AuthGuard) // this guard is applied to all routes in this controller
export class WalletController {
  constructor(private readonly walletService: WalletService) {
    console.log('WalletController constructor');
  }

  // get my wallets
  @Get()
  async getMyWallets(@Req() req: Request) {
    return await this.walletService.getMyWallets(req);
  }

  // get specific users wallets
  @Get('/user/:userId')
  async getWalletByUserId(
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return await this.walletService.getWalletsByUserId(userId, req);
  }

  // get specific wallet
  @Get('/:id')
  async getWalletById(@Param('id') id: string, @Req() req: Request) {
    return await this.walletService.getWalletById(id, req);
  }

  @HttpCode(HttpStatus.CREATED)
  @Post()
  async createWallet(
    @Body() body: CreateWalletRequestDto,
    @Req() req: Request,
  ) {
    return await this.walletService.createWallet(body, req);
  }

  @Post('/:id/deposits')
  async depositToWallet(
    @Param('id') id: string,
    @Body() body: DepositToWalletRequestDto,
    @Req() req: Request,
  ) {
    return await this.walletService.depositToWallet(id, body, req);
  }

  @Post('/:id/withdrawals')
  async withdrawFromWallet(
    @Param('id') id: string,
    @Body() body: WithdrawFromWalletRequestDto,
    @Req() req: Request,
  ) {
    return await this.walletService.withdrawFromWallet(id, body, req);
  }

  @Post('/:id/transfers')
  async createTransfer(
    @Param('id') id: string,
    @Body() body: CreateTransferRequestDto,
    @Req() req: Request,
  ) {
    return await this.walletService.createTransfer(id, body, req);
  }

  @Get('/:id/recompute-balance')
  async recomputeWalletBalance(@Param('id') id: string, @Req() req: Request) {
    return await this.walletService.recomputeWalletBalance(id, req);
  }
}
