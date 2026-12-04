import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { ReasonDto } from '../common/dto/reason.dto.js';
import { UpsertExpenseDto } from './dto/expense.dto.js';
import { ExpensesService } from './expenses.service.js';

@Controller('splittrax/trips/:tripId/expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  /** Idempotent upsert: the client chooses the id (UUID v4). */
  @Put(':id')
  upsert(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertExpenseDto,
  ) {
    return this.expenses.upsert(tripId, userId, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): void {
    this.expenses.remove(tripId, userId, id);
  }

  /** The payer or the trip admin takes it out of the balances. */
  @Post(':id/void')
  @HttpCode(200)
  voidExpense(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.expenses.void(tripId, userId, id, dto?.reason);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.expenses.restore(tripId, userId, id);
  }
}
