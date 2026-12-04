import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { conflict, notFound } from '../common/api-error.js';
import { ActivityLogger } from '../mock/activity-logger.service.js';
import { MockStore } from '../mock/mock-store.js';
import type { SavedPlaceRecord } from '../mock/models.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import type { SavePlaceDto } from './dto/place.dto.js';

/** Group picks only. Searching for places stays in the Flutter app. */
@Injectable()
export class PlacesService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
    private readonly activity: ActivityLogger,
  ) {}

  list(tripId: string, userId: string) {
    this.access.requireMember(tripId, userId);
    return this.store.places
      .filter((p) => p.tripId === tripId)
      .map((p) => ({ ...p }));
  }

  save(tripId: string, userId: string, dto: SavePlaceDto) {
    const { me } = this.access.requireMember(tripId, userId);
    if (
      this.store.places.some(
        (p) => p.tripId === tripId && p.placeRef === dto.placeRef,
      )
    ) {
      throw conflict('PLACE_ALREADY_SAVED', 'This place is already saved');
    }

    const record: SavedPlaceRecord = {
      id: dto.id ?? randomUUID(),
      tripId,
      placeRef: dto.placeRef,
      name: dto.name,
      category: dto.category,
      savedByMemberId: me.id,
    };
    this.store.places.push(record);
    this.activity.log({
      tripId,
      type: 'place_saved',
      actorMemberId: me.id,
      title: record.name,
      refId: record.id,
    });
    return { ...record };
  }

  remove(tripId: string, userId: string, placeId: string): void {
    this.access.requireMember(tripId, userId);
    const exists = this.store.places.some(
      (p) => p.id === placeId && p.tripId === tripId,
    );
    if (!exists) throw notFound('PLACE_NOT_FOUND', 'Saved place not found');
    this.store.places = this.store.places.filter((p) => p.id !== placeId);
  }
}
