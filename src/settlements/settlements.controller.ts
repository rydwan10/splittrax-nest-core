import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { ReasonDto } from '../common/dto/reason.dto.js';
import { CreateSettlementDto } from './dto/settlement.dto.js';
import { SettlementsService } from './settlements.service.js';

@Controller('splittrax/trips/:tripId/settlements')
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Post()
  create(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: CreateSettlementDto,
  ) {
    return this.settlements.create(tripId, userId, dto);
  }

  /** The member who paid, or the trip admin, takes it out of the balances. */
  @Post(':id/void')
  @HttpCode(200)
  voidSettlement(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.settlements.void(tripId, userId, id, dto?.reason);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.settlements.restore(tripId, userId, id);
  }
}
