import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ForeignExchangeService } from './foreignExchange.service';
import { GetFxQuoteDto, GetFxQuoteResponseDto } from './dto/getFxQuote.dto';
// import { Currency } from 'generated/prisma/enums';
import type { Request } from 'express';
import { TransferFxDto } from './dto/transferFx.dto';

@Controller('fx')
export class ForeignExchangeController {
  constructor(
    private readonly foreignExchangeService: ForeignExchangeService,
  ) {}

  @Get('/quote')
  async getFxQuote(
    @Query() query: GetFxQuoteDto,
    @Req() req: Request,
  ): Promise<GetFxQuoteResponseDto> {
    return await this.foreignExchangeService.getFxQuote(query, req);
  }

  @Post('/transfer')
  async transferFx(@Body() body: TransferFxDto, @Req() req: Request) {
    return await this.foreignExchangeService.transferFx(body, req);
  }
}
