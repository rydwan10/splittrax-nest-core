import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from '../mock/models.js';
import { SEED_IDS, SEED_INVITE_CODE, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

describe('InvitesService', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  describe('create', () => {
    it('issues a code in the Flutter alphabet that expires in 7 days', () => {
      const m = h.trips.addMember(SEED_IDS.tripBandung, SEED_USERS.me, { displayName: 'Citra' });
      const invite = h.invites.create(SEED_IDS.tripBandung, SEED_USERS.me, m.id);

      expect(invite.code).toHaveLength(INVITE_CODE_LENGTH);
      for (const ch of invite.code) expect(INVITE_CODE_ALPHABET).toContain(ch);
      expect(invite).toMatchObject({ tripId: SEED_IDS.tripBandung, memberId: m.id });
      const days = (Date.parse(invite.expiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.99);
      expect(days).toBeLessThanOrEqual(7);
    });

    it('replaces the previous invite for the same placeholder', () => {
      const first = h.invites.create(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberFarhan);
      const second = h.invites.create(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberFarhan);
      expect(second.code).not.toBe(first.code);
      expect(h.store.invites.filter((i) => i.memberId === SEED_IDS.memberFarhan)).toHaveLength(1);
      expectApiError(() => h.invites.preview(SEED_INVITE_CODE), 404, 'INVITE_NOT_FOUND');
    });

    it('refuses a member who already has an account', () => {
      expectApiError(
        () => h.invites.create(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberAlya),
        409,
        'MEMBER_NOT_PLACEHOLDER',
      );
    });

    it('404s for a member outside the trip', () => {
      expectApiError(
        () => h.invites.create(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberBima),
        404,
        'MEMBER_NOT_FOUND',
      );
    });

    it('requires trip membership', () => {
      expectApiError(
        () => h.invites.create(SEED_IDS.tripBali, SEED_USERS.other, SEED_IDS.memberFarhan),
        404,
        'TRIP_NOT_FOUND',
      );
    });
  });

  describe('preview', () => {
    it('shows the trip, the placeholder and the member count', () => {
      const p = h.invites.preview(SEED_INVITE_CODE);
      expect(p.invite.code).toBe(SEED_INVITE_CODE);
      expect(p.trip.name).toBe('Trip to Bali');
      expect(p.member).toMatchObject({ displayName: 'Farhan', userId: null, isMe: false });
      expect(p.memberCount).toBe(4);
    });

    it('404s for an unknown code', () => {
      expectApiError(() => h.invites.preview('NOPE2345'), 404, 'INVITE_NOT_FOUND');
    });

    it('410s once expired', () => {
      h.store.invites[0].expiresAt = new Date(Date.now() - 1000).toISOString();
      expectApiError(() => h.invites.preview(SEED_INVITE_CODE), 410, 'INVITE_EXPIRED');
    });

    it('409s when the placeholder was already claimed', () => {
      h.store.members.find((m) => m.id === SEED_IDS.memberFarhan)!.userId = 'user-x';
      expectApiError(
        () => h.invites.preview(SEED_INVITE_CODE),
        409,
        'INVITE_ALREADY_CLAIMED',
      );
    });
  });

  describe('claim', () => {
    it('links the placeholder to the caller and logs member_joined', () => {
      const res = h.invites.claim(SEED_INVITE_CODE, 'user-farhan', {});
      expect(res).toEqual({ tripId: SEED_IDS.tripBali });

      const farhan = h.store.members.find((m) => m.id === SEED_IDS.memberFarhan)!;
      expect(farhan.userId).toBe('user-farhan');
      // His existing expenses are now his: the trip shows up for him.
      expect(h.trips.list('user-farhan').map((l) => l.trip.id)).toEqual([SEED_IDS.tripBali]);

      expect(h.activity.feed('user-farhan', { limit: 1 })[0]).toMatchObject({
        type: 'member_joined',
        title: 'Farhan',
        actorIsMe: true,
      });
    });

    it('cannot be claimed twice', () => {
      h.invites.claim(SEED_INVITE_CODE, 'user-farhan', {});
      expectApiError(
        () => h.invites.claim(SEED_INVITE_CODE, 'user-other-2', {}),
        409,
        'INVITE_ALREADY_CLAIMED',
      );
    });

    it('joins as a brand-new member and leaves the placeholder claimable', () => {
      const res = h.invites.claim(SEED_INVITE_CODE, 'user-newbie', { newMemberName: 'Newbie' });
      expect(res.tripId).toBe(SEED_IDS.tripBali);

      const me = h.trips.get(SEED_IDS.tripBali, 'user-newbie').members.find((m) => m.isMe)!;
      expect(me.displayName).toBe('Newbie');
      expect(h.store.members.find((m) => m.id === SEED_IDS.memberFarhan)!.userId).toBeNull();
      expect(h.invites.preview(SEED_INVITE_CODE).invite.code).toBe(SEED_INVITE_CODE);
    });

    it('rejects someone already in the trip', () => {
      expectApiError(
        () => h.invites.claim(SEED_INVITE_CODE, SEED_USERS.alya, {}),
        409,
        'ALREADY_MEMBER',
      );
    });

    it('rejects expired and unknown codes', () => {
      h.store.invites[0].expiresAt = new Date(Date.now() - 1000).toISOString();
      expectApiError(() => h.invites.claim(SEED_INVITE_CODE, 'u', {}), 410, 'INVITE_EXPIRED');
      expectApiError(() => h.invites.claim('NOPE2345', 'u', {}), 404, 'INVITE_NOT_FOUND');
    });
  });
});
