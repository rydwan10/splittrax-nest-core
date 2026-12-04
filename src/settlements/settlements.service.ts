import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  conflict,
  forbidden,
  notFound,
  unprocessable,
} from '../common/api-error.js';
import { cleanReason } from '../common/dto/reason.dto.js';
import { ActivityLogger } from '../mock/activity-logger.service.js';
import { MockStore } from '../mock/mock-store.js';
import type {
  MemberRecord,
  SettlementRecord,
  TripRecord,
} from '../mock/models.js';
import { settlementDto } from '../mock/serializers.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import type { CreateSettlementDto } from './dto/settlement.dto.js';

@Injectable()
export class SettlementsService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
    private readonly activity: ActivityLogger,
  ) {}

  create(tripId: string, userId: string, dto: CreateSettlementDto) {
    this.access.requireMember(tripId, userId);

    if (dto.fromMemberId === dto.toMemberId) {
      throw unprocessable(
        'SAME_MEMBER',
        'A member cannot settle with themselves',
      );
    }
    const members = this.access.membersOf(tripId);
    const from = members.find((m) => m.id === dto.fromMemberId);
    const to = members.find((m) => m.id === dto.toMemberId);
    if (!from || !to) {
      throw unprocessable('UNKNOWN_MEMBER', 'Both members must be in this trip');
    }

    // A retry with the same id returns the stored row instead of duplicating.
    if (dto.id) {
      const existing = this.store.settlements.find((s) => s.id === dto.id);
      if (existing) {
        if (existing.tripId !== tripId) {
          throw conflict('SETTLEMENT_ID_CONFLICT', 'That id belongs to another trip');
        }
        return settlementDto(existing);
      }
    }

    const record: SettlementRecord = {
      id: dto.id ?? randomUUID(),
      tripId,
      fromMemberId: from.id,
      toMemberId: to.id,
      amount: dto.amount,
      createdAt: new Date().toISOString(),
      voidedAt: null,
      voidedByMemberId: null,
      voidReason: null,
    };
    this.store.settlements.push(record);
    this.activity.log({
      tripId,
      type: 'settlement_added',
      actorMemberId: from.id,
      title: to.displayName,
      amount: record.amount,
      refId: record.id,
    });
    return settlementDto(record);
  }

  /**
   * Takes a recorded payment out of the balances (for example it was recorded
   * by mistake). Allowed for the member who paid or the trip admin.
   */
  void(tripId: string, userId: string, settlementId: string, reason?: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const settlement = this.requireSettlement(tripId, settlementId);
    if (settlement.voidedAt !== null) {
      throw conflict('ALREADY_VOIDED', 'This payment is already voided');
    }
    this.requirePayerOrAdmin(trip, me, settlement);

    settlement.voidedAt = new Date().toISOString();
    settlement.voidedByMemberId = me.id;
    settlement.voidReason = cleanReason(reason);
    this.logChange('settlement_voided', tripId, me, settlement);
    return settlementDto(settlement);
  }

  restore(tripId: string, userId: string, settlementId: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const settlement = this.requireSettlement(tripId, settlementId);
    if (settlement.voidedAt === null) {
      throw conflict('NOT_VOIDED', "This payment isn't voided");
    }
    this.requirePayerOrAdmin(trip, me, settlement);

    settlement.voidedAt = null;
    settlement.voidedByMemberId = null;
    settlement.voidReason = null;
    this.logChange('settlement_restored', tripId, me, settlement);
    return settlementDto(settlement);
  }

  private requireSettlement(
    tripId: string,
    settlementId: string,
  ): SettlementRecord {
    const settlement = this.store.settlements.find(
      (s) => s.id === settlementId && s.tripId === tripId,
    );
    if (!settlement) {
      throw notFound('SETTLEMENT_NOT_FOUND', 'Payment not found');
    }
    return settlement;
  }

  /** The admin may also act for placeholders, who can't act themselves. */
  private requirePayerOrAdmin(
    trip: TripRecord,
    me: MemberRecord,
    settlement: SettlementRecord,
  ): void {
    if (me.id !== settlement.fromMemberId && !this.access.isAdmin(trip, me)) {
      throw forbidden();
    }
  }

  private logChange(
    type: 'settlement_voided' | 'settlement_restored',
    tripId: string,
    me: MemberRecord,
    settlement: SettlementRecord,
  ): void {
    const to = this.store.members.find((m) => m.id === settlement.toMemberId);
    this.activity.log({
      tripId,
      type,
      actorMemberId: me.id,
      title: to?.displayName ?? '',
      amount: settlement.amount,
      refId: settlement.id,
    });
  }
}
