import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { ClaimInviteDto, CreateInviteDto } from './dto/invite.dto.js';
import { InvitesService } from './invites.service.js';

@Controller('splittrax')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Post('trips/:tripId/invites')
  create(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: CreateInviteDto,
  ) {
    return this.invites.create(tripId, userId, dto.memberId);
  }

  /** Public: the join screen loads this before the user signs in. */
  @Get('invites/:code')
  preview(@Param('code') code: string) {
    return this.invites.preview(code);
  }

  @Post('invites/:code/claim')
  @HttpCode(200)
  claim(
    @CurrentUserId() userId: string,
    @Param('code') code: string,
    @Body() dto: ClaimInviteDto,
  ) {
    return this.invites.claim(code, userId, dto);
  }
}
