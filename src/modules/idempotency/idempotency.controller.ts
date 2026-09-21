import { Body, Controller, Req, UseGuards } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';
import { AuthGuard } from '../auth/auth.guard';
// import { ClaimKeyDto } from './dto/claimKey.dto';
import type { Request } from 'express';
import { CompleteKeyRequestDto } from './dto/completeKey.dto';

@Controller('idempotency')
@UseGuards(AuthGuard)
export class IdempotencyController {
  constructor(private readonly idempotencyService: IdempotencyService) {}

  async claimKey(@Req() req: Request) {
    return this.idempotencyService.claimKey(req);
  }

  async completeKey(@Req() req: Request, @Body() body: CompleteKeyRequestDto) {
    return this.idempotencyService.completeKey(req, body);
  }

  async deleteCompletedKeysCronJob() {
    return await this.idempotencyService.deleteCompletedKeysCronJob();
  }
}
