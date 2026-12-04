import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/current-user.decorator.js';
import { SavePlaceDto } from './dto/place.dto.js';
import { PlacesService } from './places.service.js';

@Controller('splittrax/trips/:tripId/places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  list(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.places.list(tripId, userId);
  }

  @Post()
  save(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() dto: SavePlaceDto,
  ) {
    return this.places.save(tripId, userId, dto);
  }

  @Delete(':id')
  remove(
    @CurrentUserId() userId: string,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): void {
    this.places.remove(tripId, userId, id);
  }
}
