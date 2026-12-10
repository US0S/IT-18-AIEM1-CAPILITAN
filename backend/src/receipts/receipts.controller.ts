import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CreateReceiptDto } from './dto/create-receipt.dto';
import { ReceiptsService } from './receipts.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  @Post()
  create(
    @Body() input: CreateReceiptDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.receiptsService.create(input, request.user);
  }

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.receiptsService.findAll(request.user);
  }

  @Get(':id/download')
  async download(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const receipt = await this.receiptsService.download(id, request.user);
    response
      .status(200)
      .type(receipt.mimeType)
      .setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(receipt.fileName)}`,
      )
      .send(receipt.content);
  }
}
