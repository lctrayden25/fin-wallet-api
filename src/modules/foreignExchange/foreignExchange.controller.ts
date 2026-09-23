import { Controller, Get, Query, Req } from '@nestjs/common';
import { ForeignExchangeService } from './foreignExchange.service';
import { GetFxQuoteDto } from './dto/getFxQuote.dto';
import type { Request } from 'express';

@Controller('fx')
export class ForeignExchangeController {
  constructor(
    private readonly foreignExchangeService: ForeignExchangeService,
  ) {}

  @Get('/testing')
  testing() {
    return this.foreignExchangeService.testing();
  }

  @Get('/quote')
  async getFxQuote(@Query() query: GetFxQuoteDto, @Req() req: Request) {
    return await this.foreignExchangeService.getFxQuote(query, req);
  }
}
