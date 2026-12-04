import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { ReasonDto } from '../common/dto/reason.dto.js';
import { AddMemberDto, CreateTripDto } from './dto/trip.dto.js';
import { TripsService } from './trips.service.js';

@Controller('splittrax/trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.trips.list(userId);
  }

  @Post()
  create(@CurrentUserId() userId: string, @Body() dto: CreateTripDto) {
    return this.trips.create(userId, dto);
  }

  @Get(':tripId')
  get(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.trips.get(tripId, userId);
  }

  /** Admin only; empty trips only (otherwise cancel). */
  @Delete(':tripId')
  remove(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ): void {
    this.trips.remove(tripId, userId);
  }

  /** Admin only. Debts stay and can still be settled. */
  @Post(':tripId/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: ReasonDto,
  ) {
    return this.trips.cancel(tripId, userId, dto?.reason);
  }

  /** Admin only. */
  @Post(':tripId/reopen')
  @HttpCode(200)
  reopen(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.trips.reopen(tripId, userId);
  }

  @Post(':tripId/members')
  addMember(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.trips.addMember(tripId, userId, dto);
  }

  @Delete(':tripId/members/:memberId')
  removeMember(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): void {
    this.trips.removeMember(tripId, userId, memberId);
  }

  @Post(':tripId/members/:memberId/leave')
  @HttpCode(200)
  leave(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.trips.leave(tripId, userId, memberId);
  }

  @Post(':tripId/members/:memberId/rejoin')
  @HttpCode(200)
  rejoin(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.trips.rejoin(tripId, userId, memberId);
  }
}
