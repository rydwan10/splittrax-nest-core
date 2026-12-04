import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

const NEW_EXPENSE = '00000000-0000-4000-8000-0000000c0001';
const {
  tripBali,
  tripLombok,
  memberRydwan,
  memberAlya,
  memberDika,
  memberFarhan,
  memberSasha,
  memberTomi,
} = SEED_IDS;

describe('Trip lifecycle', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const bali = () => h.store.trips.find((t) => t.id === tripBali)!;
  const member = (id: string) => h.store.members.find((m) => m.id === id)!;

  describe('seed', () => {
    it('makes the creator the admin of every trip', () => {
      for (const trip of h.store.trips) {
        const admin = h.store.members.find((m) => m.id === trip.createdByMemberId);
        expect(admin?.tripId).toBe(trip.id);
      }
    });

    it('has a canceled trip with debts, a voided expense and payment, and a member who left', () => {
      const lombok = h.trips.get(tripLombok, SEED_USERS.me);
      expect(lombok.trip).toMatchObject({
        canceledAt: expect.any(String),
        canceledByMemberId: SEED_IDS.memberRydwanLombok,
        cancelReason: 'Flights got canceled',
      });
      expect(lombok.members.find((m) => m.id === memberTomi)?.leftAt).toEqual(
        expect.any(String),
      );
      expect(lombok.expenses.filter((e) => e.voidedAt !== null)).toHaveLength(1);
      expect(lombok.settlements.filter((s) => s.voidedAt !== null)).toHaveLength(1);
    });
  });

  describe('cancel', () => {
    it('lets the admin cancel with a reason and logs trip_canceled', () => {
      const trip = h.trips.cancel(tripBali, SEED_USERS.me, '  Flights got canceled  ');
      expect(trip).toMatchObject({
        canceledByMemberId: memberRydwan,
        cancelReason: 'Flights got canceled',
      });
      expect(Date.parse(trip.canceledAt!)).not.toBeNaN();

      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'trip_canceled',
        actorName: 'Rydwan',
        title: 'Trip to Bali',
        refExists: true,
      });
    });

    it('keeps the ledger: balances stay and can still be settled', () => {
      h.trips.cancel(tripBali, SEED_USERS.me);
      const ledger = h.trips.get(tripBali, SEED_USERS.me);
      expect(ledger.expenses).toHaveLength(4);
      expect(ledger.settlements).toHaveLength(1);
      const settled = h.settlements.create(tripBali, SEED_USERS.me, {
        fromMemberId: memberRydwan,
        toMemberId: memberAlya,
        amount: 10_000,
      });
      expect(settled.amount).toBe(10_000);
    });

    it('stores an empty reason as null', () => {
      expect(h.trips.cancel(tripBali, SEED_USERS.me, '   ').cancelReason).toBeNull();
      expect(bali().canceledAt).not.toBeNull();
    });

    it('is admin only (403)', () => {
      expectApiError(
        () => h.trips.cancel(tripBali, SEED_USERS.alya),
        403,
        'FORBIDDEN_ACTION',
      );
      expect(bali().canceledAt).toBeNull();
    });

    it('is forbidden when already canceled', () => {
      expectApiError(
        () => h.trips.cancel(tripLombok, SEED_USERS.me),
        403,
        'FORBIDDEN_ACTION',
      );
    });

    it('404s for a non-member', () => {
      expectApiError(
        () => h.trips.cancel(tripBali, SEED_USERS.other),
        404,
        'TRIP_NOT_FOUND',
      );
    });
  });

  describe('reopen', () => {
    it('clears the cancellation and logs trip_reopened', () => {
      const trip = h.trips.reopen(tripLombok, SEED_USERS.me);
      expect(trip).toMatchObject({
        canceledAt: null,
        canceledByMemberId: null,
        cancelReason: null,
      });
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'trip_reopened',
        refExists: true,
      });
    });

    it('is forbidden for a trip that is not canceled and for non-admins', () => {
      expectApiError(
        () => h.trips.reopen(tripBali, SEED_USERS.me),
        403,
        'FORBIDDEN_ACTION',
      );
      h.trips.cancel(tripBali, SEED_USERS.me);
      expectApiError(
        () => h.trips.reopen(tripBali, SEED_USERS.alya),
        403,
        'FORBIDDEN_ACTION',
      );
    });
  });

  describe('delete', () => {
    const makeEmptyTrip = () => {
      const trip = h.trips.create('user-new', { name: 'Empty', creatorName: 'Nia' });
      h.trips.addMember(trip.id, 'user-new', { displayName: 'Rafi' });
      return trip.id;
    };

    it('deletes an empty trip with its members, invites, places and activity', () => {
      const id = makeEmptyTrip();
      const rafi = h.store.members.find((m) => m.tripId === id && m.userId === null)!;
      h.invites.create(id, 'user-new', rafi.id);
      h.places.save(id, 'user-new', {
        placeRef: 'fake:x',
        name: 'X',
        category: 'food',
      });

      h.trips.remove(id, 'user-new');

      expect(h.store.trips.some((t) => t.id === id)).toBe(false);
      for (const rows of [
        h.store.members,
        h.store.invites,
        h.store.places,
        h.store.activity,
      ]) {
        expect(rows.some((r) => r.tripId === id)).toBe(false);
      }
      expectApiError(() => h.trips.get(id, 'user-new'), 404, 'TRIP_NOT_FOUND');
    });

    it('refuses a trip that has expenses (409 TRIP_NOT_EMPTY)', () => {
      expectApiError(
        () => h.trips.remove(tripBali, SEED_USERS.me),
        409,
        'TRIP_NOT_EMPTY',
      );
    });

    it('counts voided expenses and a payment alone', () => {
      const id = makeEmptyTrip();
      const [nia, rafi] = h.store.members.filter((m) => m.tripId === id);
      const expense = h.expenses.upsert(id, 'user-new', NEW_EXPENSE, {
        title: 'Taxi',
        totalAmount: 20_000,
        paidByMemberId: nia.id,
        date: '2026-12-03T10:00:00.000Z',
        splitMode: 'equal',
        splits: [
          { memberId: nia.id, amount: 10_000 },
          { memberId: rafi.id, amount: 10_000 },
        ],
      });
      h.expenses.void(id, 'user-new', expense.id);
      expectApiError(() => h.trips.remove(id, 'user-new'), 409, 'TRIP_NOT_EMPTY');

      const other = h.trips.create('user-new', { name: 'Payments only' });
      const members = [
        h.store.members.find((m) => m.tripId === other.id)!,
        h.trips.addMember(other.id, 'user-new', { displayName: 'Rafi' }),
      ];
      h.settlements.create(other.id, 'user-new', {
        fromMemberId: members[1].id,
        toMemberId: members[0].id,
        amount: 1_000,
      });
      expectApiError(() => h.trips.remove(other.id, 'user-new'), 409, 'TRIP_NOT_EMPTY');
    });

    it('is admin only (403)', () => {
      const id = makeEmptyTrip();
      const rafi = h.store.members.find((m) => m.tripId === id && m.userId === null)!;
      rafi.userId = 'user-rafi';
      expectApiError(() => h.trips.remove(id, 'user-rafi'), 403, 'FORBIDDEN_ACTION');
    });
  });

  describe('canceled trip guards', () => {
    it('refuses a new member (409 TRIP_CANCELED)', () => {
      expectApiError(
        () => h.trips.addMember(tripLombok, SEED_USERS.me, { displayName: 'Citra' }),
        409,
        'TRIP_CANCELED',
      );
    });

    it('refuses an invite claim that would create a new member, but not taking over a placeholder', () => {
      const invite = h.invites.create(tripLombok, SEED_USERS.me, memberSasha);
      expectApiError(
        () => h.invites.claim(invite.code, 'user-new', { newMemberName: 'Citra' }),
        409,
        'TRIP_CANCELED',
      );
      expect(h.invites.claim(invite.code, 'user-sasha', {})).toEqual({
        tripId: tripLombok,
      });
      expect(member(memberSasha).userId).toBe('user-sasha');
    });
  });

  describe('leave', () => {
    it('lets the admin mark a referenced member as left and logs member_left', () => {
      const m = h.trips.leave(tripBali, SEED_USERS.me, memberDika);
      expect(m.leftAt).toEqual(expect.any(String));
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'member_left',
        title: 'Dika',
        refExists: true,
      });
    });

    it('lets a member mark themselves, but nobody else', () => {
      expectApiError(
        () => h.trips.leave(tripBali, SEED_USERS.alya, memberFarhan),
        403,
        'FORBIDDEN_ACTION',
      );
      expect(h.trips.leave(tripBali, SEED_USERS.alya, memberAlya).leftAt).not.toBeNull();
    });

    it('never lets the admin leave, and not twice', () => {
      expectApiError(
        () => h.trips.leave(tripBali, SEED_USERS.me, memberRydwan),
        403,
        'FORBIDDEN_ACTION',
      );
      h.trips.leave(tripBali, SEED_USERS.me, memberDika);
      expectApiError(
        () => h.trips.leave(tripBali, SEED_USERS.me, memberDika),
        403,
        'FORBIDDEN_ACTION',
      );
    });

    it('keeps the member in the ledger and in history', () => {
      h.trips.leave(tripBali, SEED_USERS.me, memberDika);
      const ledger = h.trips.get(tripBali, SEED_USERS.me);
      expect(ledger.members).toHaveLength(4);
      expect(ledger.expenses.some((e) => e.paidByMemberId === memberDika)).toBe(true);
    });

    it('404s for an unknown member', () => {
      expectApiError(
        () => h.trips.leave(tripBali, SEED_USERS.me, '00000000-0000-4000-8000-00000000ffff'),
        404,
        'MEMBER_NOT_FOUND',
      );
    });
  });

  describe('rejoin', () => {
    it('lets the admin or the member bring them back and logs member_rejoined', () => {
      h.trips.leave(tripBali, SEED_USERS.me, memberDika);
      expect(h.trips.rejoin(tripBali, SEED_USERS.me, memberDika).leftAt).toBeNull();
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'member_rejoined',
        title: 'Dika',
      });

      h.trips.leave(tripBali, SEED_USERS.alya, memberAlya);
      expect(h.trips.rejoin(tripBali, SEED_USERS.alya, memberAlya).leftAt).toBeNull();
    });

    it('is forbidden for someone who has not left or for other members', () => {
      expectApiError(
        () => h.trips.rejoin(tripBali, SEED_USERS.me, memberDika),
        403,
        'FORBIDDEN_ACTION',
      );
      h.trips.leave(tripBali, SEED_USERS.me, memberDika);
      expectApiError(
        () => h.trips.rejoin(tripBali, SEED_USERS.alya, memberDika),
        403,
        'FORBIDDEN_ACTION',
      );
    });

    it('is refused while the trip is canceled (409 TRIP_CANCELED)', () => {
      expectApiError(
        () => h.trips.rejoin(tripLombok, SEED_USERS.me, memberTomi),
        409,
        'TRIP_CANCELED',
      );
      h.trips.reopen(tripLombok, SEED_USERS.me);
      expect(h.trips.rejoin(tripLombok, SEED_USERS.me, memberTomi).leftAt).toBeNull();
    });
  });

  describe('removeMember', () => {
    it("never removes the trip's admin (403), even when someone else asks", () => {
      expectApiError(
        () => h.trips.removeMember(tripBali, SEED_USERS.alya, memberRydwan),
        403,
        'FORBIDDEN_ACTION',
      );
    });

    it('still refuses a referenced member, voided records included', () => {
      h.expenses.void(tripBali, SEED_USERS.me, SEED_IDS.expenseScooter);
      expectApiError(
        () => h.trips.removeMember(tripBali, SEED_USERS.me, memberDika),
        409,
        'MEMBER_HAS_EXPENSES',
      );
    });
  });
});
