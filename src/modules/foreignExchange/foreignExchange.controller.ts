import { Body, Controller, Get, Req } from '@nestjs/common';
import { ForeignExchangeService } from './foreignExchange.service';
import { GetFxQuoteDto } from './dto/getFxQuote.dto';
// import { Currency } from 'generated/prisma/enums';
import type { Request } from 'express';

@Controller('fx')
export class ForeignExchangeController {
  constructor(
    private readonly foreignExchangeService: ForeignExchangeService,
  ) {}

  @Get('/quote')
  async getFxQuote(@Body() body: GetFxQuoteDto, @Req() req: Request) {
    return await this.foreignExchangeService.getFxQuote(body, req);
  }
}
