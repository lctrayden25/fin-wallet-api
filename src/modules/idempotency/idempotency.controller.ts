import { Body, Controller, Get, Req, UseGuards } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';
import { AuthGuard } from '../auth/auth.guard';
// import { ClaimKeyDto } from './dto/claimKey.dto';
import type { Request } from 'express';
import { CompleteKeyDto } from './dto/completeKey.dto';

@Controller('idempotency')
@UseGuards(AuthGuard)
export class IdempotencyController {
  constructor(private readonly idempotencyService: IdempotencyService) {}

  @Get()
  async claimKey(@Req() req: Request) {
    return this.idempotencyService.claimKey(req);
  }

  async completeKey(@Req() req: Request, @Body() body: CompleteKeyDto) {
    return this.idempotencyService.completeKey(req, body);
  }
}
