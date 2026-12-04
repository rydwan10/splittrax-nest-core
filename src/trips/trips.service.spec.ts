import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

describe('TripsService', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  describe('list', () => {
    it('returns only the trips the caller belongs to, newest first', () => {
      const ledgers = h.trips.list(SEED_USERS.me);
      expect(ledgers.map((l) => l.trip.id)).toEqual([
        SEED_IDS.tripBali,
        SEED_IDS.tripBandung,
        SEED_IDS.tripLombok,
      ]);
    });

    it('hides trips from strangers', () => {
      expect(h.trips.list('user-nobody')).toEqual([]);
    });

    it('marks only the caller as isMe', () => {
      const bali = h.trips.list(SEED_USERS.me)[0];
      const mine = bali.members.filter((m) => m.isMe);
      expect(mine.map((m) => m.id)).toEqual([SEED_IDS.memberRydwan]);

      const asAlya = h.trips.list(SEED_USERS.alya)[0];
      expect(asAlya.members.find((m) => m.isMe)?.id).toBe(SEED_IDS.memberAlya);
    });

    it('returns expenses newest first', () => {
      const bali = h.trips.list(SEED_USERS.me)[0];
      const dates = bali.expenses.map((e) => Date.parse(e.date));
      expect(dates).toEqual([...dates].sort((a, b) => b - a));
    });
  });

  describe('get', () => {
    it('returns the full ledger', () => {
      const ledger = h.trips.get(SEED_IDS.tripBali, SEED_USERS.me);
      expect(ledger.members).toHaveLength(4);
      expect(ledger.expenses).toHaveLength(4);
      expect(ledger.settlements).toHaveLength(1);
    });

    it('404s for a trip the caller is not in', () => {
      expectApiError(
        () => h.trips.get(SEED_IDS.tripOther, SEED_USERS.me),
        404,
        'TRIP_NOT_FOUND',
      );
    });

    it('404s for an unknown trip', () => {
      expectApiError(
        () => h.trips.get('00000000-0000-4000-8000-00000000ffff', SEED_USERS.me),
        404,
        'TRIP_NOT_FOUND',
      );
    });
  });

  describe('create', () => {
    it('creates the trip with the caller as its first member', () => {
      const trip = h.trips.create('user-new', {
        name: 'Trip to Lombok',
        destination: 'Lombok',
        creatorName: 'Sari',
      });
      expect(trip).toMatchObject({
        name: 'Trip to Lombok',
        destination: 'Lombok',
        lat: null,
        startDate: null,
      });

      const ledger = h.trips.get(trip.id, 'user-new');
      expect(ledger.members).toHaveLength(1);
      expect(ledger.members[0]).toMatchObject({
        displayName: 'Sari',
        userId: 'user-new',
        isMe: true,
        colorHex: '#FFD95A',
      });
    });

    it('defaults the creator name and treats a blank destination as none', () => {
      const trip = h.trips.create('user-new', { name: 'Day out', destination: '' });
      expect(trip.destination).toBeNull();
      expect(h.trips.get(trip.id, 'user-new').members[0].displayName).toBe('Me');
    });

    it('logs a trip_created activity', () => {
      const trip = h.trips.create('user-new', { name: 'Day out' });
      const feed = h.activity.feed('user-new', {});
      expect(feed).toHaveLength(1);
      expect(feed[0]).toMatchObject({
        type: 'trip_created',
        tripId: trip.id,
        title: 'Day out',
        actorIsMe: true,
        refExists: true,
      });
    });

    it('rejects lat without lng', () => {
      expectApiError(
        () => h.trips.create('u', { name: 'X', lat: -8.4 }),
        422,
        'INVALID_COORDINATES',
      );
    });

    it('rejects an end date before the start date', () => {
      expectApiError(
        () =>
          h.trips.create('u', {
            name: 'X',
            startDate: '2026-12-10',
            endDate: '2026-12-01',
          }),
        422,
        'INVALID_DATES',
      );
    });

    it('accepts a same-day trip', () => {
      const trip = h.trips.create('u', {
        name: 'X',
        startDate: '2026-12-10',
        endDate: '2026-12-10',
      });
      expect(trip.startDate).toBe('2026-12-10');
    });
  });

  describe('addMember', () => {
    it('adds an unclaimed placeholder with the next palette color', () => {
      const m = h.trips.addMember(SEED_IDS.tripBandung, SEED_USERS.me, {
        displayName: 'Citra',
      });
      expect(m).toMatchObject({
        displayName: 'Citra',
        userId: null,
        isMe: false,
        // The first two palette colors are taken by Rydwan and Bima.
        colorHex: '#FFB3C7',
      });
    });

    it('honors an explicit color, normalised to upper case', () => {
      const m = h.trips.addMember(SEED_IDS.tripBandung, SEED_USERS.me, {
        displayName: 'Citra',
        colorHex: '#aabbcc',
      });
      expect(m.colorHex).toBe('#AABBCC');
    });

    it('logs member_added by the caller', () => {
      h.trips.addMember(SEED_IDS.tripBandung, SEED_USERS.me, { displayName: 'Citra' });
      const latest = h.activity.feed(SEED_USERS.me, { limit: 1 })[0];
      expect(latest).toMatchObject({
        type: 'member_added',
        title: 'Citra',
        actorName: 'Rydwan',
        actorIsMe: true,
      });
    });

    it('is forbidden for non-members', () => {
      expectApiError(
        () =>
          h.trips.addMember(SEED_IDS.tripBali, SEED_USERS.other, {
            displayName: 'Sneaky',
          }),
        404,
        'TRIP_NOT_FOUND',
      );
    });
  });

  describe('removeMember', () => {
    it('removes an unused placeholder, its invite, and logs it', () => {
      const m = h.trips.addMember(SEED_IDS.tripBali, SEED_USERS.me, { displayName: 'Temp' });
      h.invites.create(SEED_IDS.tripBali, SEED_USERS.me, m.id);
      expect(h.store.invites.some((i) => i.memberId === m.id)).toBe(true);

      h.trips.removeMember(SEED_IDS.tripBali, SEED_USERS.me, m.id);

      expect(h.store.members.some((x) => x.id === m.id)).toBe(false);
      expect(h.store.invites.some((i) => i.memberId === m.id)).toBe(false);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'member_removed',
        title: 'Temp',
        refExists: false,
      });
    });

    it('blocks removing yourself', () => {
      expectApiError(
        () => h.trips.removeMember(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberRydwan),
        400,
        'CANNOT_REMOVE_SELF',
      );
    });

    it.each([
      ['paid an expense', SEED_IDS.memberDika],
      ['shares in an expense', SEED_IDS.memberFarhan],
      ['was settled with', SEED_IDS.memberAlya],
    ])('blocks removing a member who %s', (_label, memberId) => {
      expectApiError(
        () => h.trips.removeMember(SEED_IDS.tripBali, SEED_USERS.me, memberId),
        409,
        'MEMBER_HAS_EXPENSES',
      );
    });

    it('blocks removing a member who is only a by-item assignee', () => {
      // Make Farhan unused everywhere except one item assignment.
      h.store.expenses = h.store.expenses.filter((e) => e.id === SEED_IDS.expenseCafe);
      h.store.expenses[0].splits = h.store.expenses[0].splits.filter(
        (s) => s.memberId !== SEED_IDS.memberFarhan,
      );
      h.store.expenses[0].totalAmount -= 90_000;
      expectApiError(
        () => h.trips.removeMember(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberFarhan),
        409,
        'MEMBER_HAS_EXPENSES',
      );
    });

    it('404s for a member of another trip', () => {
      expectApiError(
        () => h.trips.removeMember(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.memberBima),
        404,
        'MEMBER_NOT_FOUND',
      );
    });
  });
});
