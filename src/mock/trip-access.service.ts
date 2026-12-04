import { Injectable } from '@nestjs/common';
import { conflict, notFound } from '../common/api-error.js';
import { MockStore } from './mock-store.js';
import type { MemberRecord, TripRecord } from './models.js';

/** Membership checks shared by every feature module. */
@Injectable()
export class TripAccessService {
  constructor(private readonly store: MockStore) {}

  /**
   * The trip and the caller's member row. Non-members get the same 404 as a
   * missing trip so ids can't be probed.
   */
  requireMember(
    tripId: string,
    userId: string,
  ): { trip: TripRecord; me: MemberRecord } {
    const trip = this.store.trips.find((t) => t.id === tripId);
    const me = this.store.members.find(
      (m) => m.tripId === tripId && m.userId === userId,
    );
    if (!trip || !me) throw notFound('TRIP_NOT_FOUND', 'Trip not found');
    return { trip, me };
  }

  /** The trip's one admin is the member who created it. */
  isAdmin(trip: TripRecord, member: MemberRecord): boolean {
    return trip.createdByMemberId === member.id;
  }

  /** New expenses, members and scans are refused in a canceled trip (409). */
  requireNotCanceled(trip: TripRecord): void {
    if (trip.canceledAt !== null) {
      throw conflict('TRIP_CANCELED', 'This trip is canceled');
    }
  }

  /** Ids of every trip the user belongs to. */
  tripIdsOf(userId: string): Set<string> {
    return new Set(
      this.store.members.filter((m) => m.userId === userId).map((m) => m.tripId),
    );
  }

  membersOf(tripId: string): MemberRecord[] {
    return this.store.members.filter((m) => m.tripId === tripId);
  }
}
