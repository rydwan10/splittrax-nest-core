import { Injectable } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { ApiError, conflict, notFound } from '../common/api-error.js';
import { ActivityLogger } from '../mock/activity-logger.service.js';
import { MockStore } from '../mock/mock-store.js';
import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_VALIDITY_MS,
  type InviteRecord,
  type MemberRecord,
  nextMemberColor,
} from '../mock/models.js';
import { memberDto, tripDto } from '../mock/serializers.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import type { ClaimInviteDto } from './dto/invite.dto.js';

@Injectable()
export class InvitesService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
    private readonly activity: ActivityLogger,
  ) {}

  create(tripId: string, userId: string, memberId: string) {
    this.access.requireMember(tripId, userId);
    const member = this.store.members.find(
      (m) => m.id === memberId && m.tripId === tripId,
    );
    if (!member) throw notFound('MEMBER_NOT_FOUND', 'Member not found');
    if (member.userId !== null) {
      throw conflict(
        'MEMBER_NOT_PLACEHOLDER',
        'This member already has an account',
      );
    }

    // One live invite per placeholder: re-inviting replaces the old link.
    this.store.invites = this.store.invites.filter(
      (i) => i.memberId !== memberId,
    );
    const invite: InviteRecord = {
      id: randomUUID(),
      tripId,
      code: this.newCode(),
      memberId,
      expiresAt: new Date(Date.now() + INVITE_VALIDITY_MS).toISOString(),
    };
    this.store.invites.push(invite);
    return { ...invite };
  }

  /** What the join screen shows before claiming. Public (no membership). */
  preview(code: string) {
    const invite = this.requireUsable(code);
    const trip = this.store.trips.find((t) => t.id === invite.tripId)!;
    const member = this.store.members.find((m) => m.id === invite.memberId)!;
    return {
      invite: { ...invite },
      trip: tripDto(trip),
      // The viewer isn't a member yet, so isMe is always false here.
      member: memberDto(member, ''),
      memberCount: this.access.membersOf(trip.id).length,
    };
  }

  claim(code: string, userId: string, dto: ClaimInviteDto) {
    const invite = this.requireUsable(code);
    const tripId = invite.tripId;

    const alreadyIn = this.store.members.some(
      (m) => m.tripId === tripId && m.userId === userId,
    );
    if (alreadyIn) {
      throw conflict('ALREADY_MEMBER', 'You are already in this trip');
    }

    if (dto.newMemberName) {
      // Taking over a placeholder below is allowed in a canceled trip (the
      // person already exists and may owe money); a brand-new member is not.
      const trip = this.store.trips.find((t) => t.id === tripId)!;
      this.access.requireNotCanceled(trip);
      const member: MemberRecord = {
        id: randomUUID(),
        tripId,
        displayName: dto.newMemberName,
        userId,
        colorHex: nextMemberColor(
          this.access.membersOf(tripId).map((m) => m.colorHex),
        ),
        leftAt: null,
      };
      this.store.members.push(member);
      this.activity.log({
        tripId,
        type: 'member_joined',
        actorMemberId: member.id,
        title: member.displayName,
        refId: member.id,
      });
      return { tripId };
    }

    const member = this.store.members.find((m) => m.id === invite.memberId)!;
    member.userId = userId;
    this.activity.log({
      tripId,
      type: 'member_joined',
      actorMemberId: member.id,
      title: member.displayName,
      refId: member.id,
    });
    return { tripId };
  }

  /** Found, not expired, and its placeholder not claimed yet. */
  private requireUsable(code: string): InviteRecord {
    const invite = this.store.invites.find((i) => i.code === code);
    if (!invite) throw notFound('INVITE_NOT_FOUND', 'Invite not found');
    if (Date.now() > Date.parse(invite.expiresAt)) {
      throw new ApiError(410, 'INVITE_EXPIRED', 'This invite has expired');
    }
    const member = this.store.members.find((m) => m.id === invite.memberId);
    if (!member) throw notFound('INVITE_NOT_FOUND', 'Invite not found');
    if (member.userId !== null) {
      throw conflict(
        'INVITE_ALREADY_CLAIMED',
        'This spot was already claimed',
      );
    }
    return invite;
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
        code += INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];
      }
      if (!this.store.invites.some((i) => i.code === code)) return code;
    }
  }
}
