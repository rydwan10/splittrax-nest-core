import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ApiError,
  conflict,
  forbidden,
  notFound,
  unprocessable,
} from '../common/api-error.js';
import { cleanReason } from '../common/dto/reason.dto.js';
import { ActivityLogger } from '../mock/activity-logger.service.js';
import { MockStore } from '../mock/mock-store.js';
import {
  type MemberRecord,
  nextMemberColor,
  type TripRecord,
} from '../mock/models.js';
import { ledgerDto, memberDto, tripDto } from '../mock/serializers.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import type { AddMemberDto, CreateTripDto } from './dto/trip.dto.js';

@Injectable()
export class TripsService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
    private readonly activity: ActivityLogger,
  ) {}

  /** Every trip the caller belongs to, newest first. */
  list(userId: string) {
    const ids = this.access.tripIdsOf(userId);
    return this.store.trips
      .filter((t) => ids.has(t.id))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((t) => ledgerDto(this.store, t, userId));
  }

  get(tripId: string, userId: string) {
    const { trip } = this.access.requireMember(tripId, userId);
    return ledgerDto(this.store, trip, userId);
  }

  create(userId: string, dto: CreateTripDto) {
    if ((dto.lat == null) !== (dto.lng == null)) {
      throw unprocessable(
        'INVALID_COORDINATES',
        'lat and lng must be provided together',
      );
    }
    if (
      dto.startDate &&
      dto.endDate &&
      Date.parse(dto.endDate) < Date.parse(dto.startDate)
    ) {
      throw unprocessable('INVALID_DATES', 'endDate is before startDate');
    }

    const creatorId = randomUUID();
    const trip: TripRecord = {
      id: randomUUID(),
      name: dto.name,
      destination: dto.destination || null,
      lat: dto.lat ?? null,
      lng: dto.lng ?? null,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      createdAt: new Date().toISOString(),
      createdByMemberId: creatorId,
      canceledAt: null,
      canceledByMemberId: null,
      cancelReason: null,
    };
    const creator: MemberRecord = {
      id: creatorId,
      tripId: trip.id,
      displayName: dto.creatorName ?? 'Me',
      userId,
      colorHex: nextMemberColor([]),
      leftAt: null,
    };
    this.store.trips.push(trip);
    this.store.members.push(creator);
    this.activity.log({
      tripId: trip.id,
      type: 'trip_created',
      actorMemberId: creator.id,
      title: trip.name,
      refId: trip.id,
    });
    return tripDto(trip);
  }

  /** Admin only. Balances stay and can still be settled. */
  cancel(tripId: string, userId: string, reason?: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    if (!this.access.isAdmin(trip, me) || trip.canceledAt !== null) {
      throw forbidden();
    }
    trip.canceledAt = new Date().toISOString();
    trip.canceledByMemberId = me.id;
    trip.cancelReason = cleanReason(reason);
    this.activity.log({
      tripId,
      type: 'trip_canceled',
      actorMemberId: me.id,
      title: trip.name,
      refId: trip.id,
    });
    return tripDto(trip);
  }

  /** Admin only. */
  reopen(tripId: string, userId: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    if (!this.access.isAdmin(trip, me) || trip.canceledAt === null) {
      throw forbidden();
    }
    trip.canceledAt = null;
    trip.canceledByMemberId = null;
    trip.cancelReason = null;
    this.activity.log({
      tripId,
      type: 'trip_reopened',
      actorMemberId: me.id,
      title: trip.name,
      refId: trip.id,
    });
    return tripDto(trip);
  }

  /**
   * Admin only, and only while no expense or payment was ever recorded
   * (voided ones count). Otherwise cancel the trip instead.
   */
  remove(tripId: string, userId: string): void {
    const { trip, me } = this.access.requireMember(tripId, userId);
    if (!this.access.isAdmin(trip, me)) throw forbidden();
    const hasRecords =
      this.store.expenses.some((e) => e.tripId === tripId) ||
      this.store.settlements.some((s) => s.tripId === tripId);
    if (hasRecords) {
      throw conflict(
        'TRIP_NOT_EMPTY',
        'This trip has expenses or payments. Cancel it instead.',
      );
    }
    this.store.trips = this.store.trips.filter((t) => t.id !== tripId);
    this.store.members = this.store.members.filter((m) => m.tripId !== tripId);
    this.store.invites = this.store.invites.filter((i) => i.tripId !== tripId);
    this.store.places = this.store.places.filter((p) => p.tripId !== tripId);
    this.store.activity = this.store.activity.filter((a) => a.tripId !== tripId);
  }

  addMember(tripId: string, userId: string, dto: AddMemberDto) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    this.access.requireNotCanceled(trip);
    const member: MemberRecord = {
      id: randomUUID(),
      tripId,
      displayName: dto.displayName,
      userId: null,
      colorHex:
        dto.colorHex?.toUpperCase() ??
        nextMemberColor(
          this.access.membersOf(tripId).map((m) => m.colorHex),
        ),
      leftAt: null,
    };
    this.store.members.push(member);
    this.activity.log({
      tripId,
      type: 'member_added',
      actorMemberId: me.id,
      title: member.displayName,
      refId: member.id,
    });
    return memberDto(member, userId);
  }

  /**
   * For a member who can't be removed because expenses or payments refer to
   * them: they keep their balance and history but are hidden from new
   * expenses. The admin can mark anyone but themselves; a member can mark
   * themselves.
   */
  leave(tripId: string, userId: string, memberId: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const member = this.requireTripMember(tripId, memberId);
    const allowed =
      member.leftAt === null &&
      member.id !== trip.createdByMemberId &&
      (this.access.isAdmin(trip, me) || member.id === me.id);
    if (!allowed) throw forbidden();

    member.leftAt = new Date().toISOString();
    this.activity.log({
      tripId,
      type: 'member_left',
      actorMemberId: me.id,
      title: member.displayName,
      refId: member.id,
    });
    return memberDto(member, userId);
  }

  /** Same people as {@link leave}; not while the trip is canceled. */
  rejoin(tripId: string, userId: string, memberId: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const member = this.requireTripMember(tripId, memberId);
    this.access.requireNotCanceled(trip);
    const allowed =
      member.leftAt !== null &&
      (this.access.isAdmin(trip, me) || member.id === me.id);
    if (!allowed) throw forbidden();

    member.leftAt = null;
    this.activity.log({
      tripId,
      type: 'member_rejoined',
      actorMemberId: me.id,
      title: member.displayName,
      refId: member.id,
    });
    return memberDto(member, userId);
  }

  removeMember(tripId: string, userId: string, memberId: string): void {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const member = this.requireTripMember(tripId, memberId);
    if (member.id === me.id) {
      throw new ApiError(
        400,
        'CANNOT_REMOVE_SELF',
        "You can't remove yourself from a trip",
      );
    }
    if (member.id === trip.createdByMemberId) {
      throw forbidden("The trip's admin can't be removed");
    }
    if (this.hasActivity(tripId, memberId)) {
      throw conflict(
        'MEMBER_HAS_EXPENSES',
        'This member paid for, shares in, or settled something',
      );
    }

    this.store.members = this.store.members.filter((m) => m.id !== memberId);
    // A pending invite for a removed placeholder is useless.
    this.store.invites = this.store.invites.filter(
      (i) => i.memberId !== memberId,
    );
    this.activity.log({
      tripId,
      type: 'member_removed',
      actorMemberId: me.id,
      title: member.displayName,
      refId: member.id,
    });
  }

  private requireTripMember(tripId: string, memberId: string): MemberRecord {
    const member = this.store.members.find(
      (m) => m.id === memberId && m.tripId === tripId,
    );
    if (!member) throw notFound('MEMBER_NOT_FOUND', 'Member not found');
    return member;
  }

  /** Voided expenses and payments count: they still refer to the member. */
  private hasActivity(tripId: string, memberId: string): boolean {
    return (
      this.store.expenses.some(
        (e) =>
          e.tripId === tripId &&
          (e.paidByMemberId === memberId ||
            e.splits.some((s) => s.memberId === memberId) ||
            e.items.some((i) => i.assigneeIds.includes(memberId))),
      ) ||
      this.store.settlements.some(
        (s) =>
          s.tripId === tripId &&
          (s.fromMemberId === memberId || s.toMemberId === memberId),
      )
    );
  }
}
