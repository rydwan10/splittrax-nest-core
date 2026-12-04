import { Injectable } from '@nestjs/common';
import { MockStore } from '../mock/mock-store.js';
import type { ActivityRecord } from '../mock/models.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import {
  type ActivityQueryDto,
  DEFAULT_ACTIVITY_LIMIT,
} from './dto/activity-query.dto.js';

@Injectable()
export class ActivityService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
  ) {}

  /**
   * Global feed across the caller's trips, newest first. Page by passing the
   * last item's `createdAt` back as `cursor`.
   */
  feed(userId: string, query: ActivityQueryDto) {
    const tripIds = this.access.tripIdsOf(userId);
    const cursor = query.cursor ? Date.parse(query.cursor) : Infinity;
    const limit = query.limit ?? DEFAULT_ACTIVITY_LIMIT;

    return this.store.activity
      .map((a, index) => ({ a, index }))
      .filter(({ a }) => tripIds.has(a.tripId) && Date.parse(a.createdAt) < cursor)
      // Newest first; insertion order breaks ties within the same millisecond.
      .sort(
        (x, y) =>
          Date.parse(y.a.createdAt) - Date.parse(x.a.createdAt) ||
          y.index - x.index,
      )
      .slice(0, limit)
      .map(({ a }) => this.toDto(a, userId));
  }

  private toDto(a: ActivityRecord, userId: string) {
    const trip = this.store.trips.find((t) => t.id === a.tripId);
    const actor = this.store.members.find((m) => m.id === a.actorMemberId);
    return {
      id: a.id,
      tripId: a.tripId,
      tripName: trip?.name ?? '',
      type: a.type,
      actorMemberId: a.actorMemberId,
      // Null when the actor has since been removed from the trip.
      actorName: actor?.displayName ?? null,
      actorColorHex: actor?.colorHex ?? null,
      actorIsMe: actor?.userId != null && actor.userId === userId,
      title: a.title,
      amount: a.amount,
      refId: a.refId,
      refExists: this.refExists(a),
      createdAt: a.createdAt,
    };
  }

  /** Whether the thing the entry is about still exists. */
  private refExists(a: ActivityRecord): boolean {
    if (!a.refId) return false;
    switch (a.type) {
      case 'trip_created':
      case 'trip_canceled':
      case 'trip_reopened':
        return this.store.trips.some((t) => t.id === a.refId);
      case 'member_added':
      case 'member_joined':
      case 'member_left':
      case 'member_rejoined':
        return this.store.members.some((m) => m.id === a.refId);
      // A voided expense or payment still exists, so its entry still links.
      case 'expense_added':
      case 'expense_updated':
      case 'expense_voided':
      case 'expense_restored':
        return this.store.expenses.some((e) => e.id === a.refId);
      case 'settlement_added':
      case 'settlement_voided':
      case 'settlement_restored':
        return this.store.settlements.some((s) => s.id === a.refId);
      case 'place_saved':
        return this.store.places.some((p) => p.id === a.refId);
      case 'member_removed':
      case 'expense_deleted':
        return false;
    }
  }
}
