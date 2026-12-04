import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness } from '../../test/support/harness.js';

describe('ActivityService.feed', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  it('spans every trip of the caller, newest first', () => {
    const feed = h.activity.feed(SEED_USERS.me, { limit: 100 });
    const times = feed.map((a) => Date.parse(a.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(new Set(feed.map((a) => a.tripName))).toEqual(
      new Set(['Trip to Bali', 'Weekend in Bandung', 'Lombok Getaway']),
    );
  });

  it('never leaks other trips', () => {
    const feed = h.activity.feed(SEED_USERS.me, { limit: 100 });
    expect(feed.every((a) => a.tripId !== SEED_IDS.tripOther)).toBe(true);
    expect(h.activity.feed('user-nobody', {})).toEqual([]);
  });

  it('flags the caller as the actor only on their own entries', () => {
    const feed = h.activity.feed(SEED_USERS.me, { limit: 100 });
    const snacks = feed.find((a) => a.refId === SEED_IDS.expenseSnacks)!;
    expect(snacks).toMatchObject({ actorName: 'Alya', actorIsMe: false, actorColorHex: '#FFB3C7' });
    const dinner = feed.find((a) => a.refId === SEED_IDS.expenseDinner)!;
    expect(dinner).toMatchObject({ actorName: 'Rydwan', actorIsMe: true });
  });

  it('returns the whole shape the Flutter ActivityEntry needs', () => {
    const entry = h.activity.feed(SEED_USERS.me, { limit: 1 })[0];
    expect(Object.keys(entry).sort()).toEqual(
      [
        'actorColorHex',
        'actorIsMe',
        'actorMemberId',
        'actorName',
        'amount',
        'createdAt',
        'id',
        'refExists',
        'refId',
        'title',
        'tripId',
        'tripName',
        'type',
      ].sort(),
    );
  });

  it('nulls the actor once they are removed from the trip', () => {
    // "Gone" joins through an invite (so they are the actor of member_joined),
    // then the owner removes them.
    const gone = h.trips.addMember(SEED_IDS.tripBandung, SEED_USERS.me, { displayName: 'Gone' });
    const { code } = h.invites.create(SEED_IDS.tripBandung, SEED_USERS.me, gone.id);
    h.invites.claim(code, 'user-gone', {});
    h.trips.removeMember(SEED_IDS.tripBandung, SEED_USERS.me, gone.id);

    const joined = h.activity
      .feed(SEED_USERS.me, { limit: 100 })
      .find((a) => a.type === 'member_joined' && a.refId === gone.id)!;
    expect(joined).toMatchObject({
      actorName: null,
      actorColorHex: null,
      actorIsMe: false,
      refExists: false,
      title: 'Gone',
    });
  });

  describe('paging', () => {
    it('honors limit', () => {
      expect(h.activity.feed(SEED_USERS.me, { limit: 3 })).toHaveLength(3);
    });

    it('defaults to 50 entries', () => {
      for (let i = 0; i < 60; i++) {
        h.logger.log({
          tripId: SEED_IDS.tripBali,
          type: 'place_saved',
          actorMemberId: SEED_IDS.memberRydwan,
          title: `p${i}`,
        });
      }
      expect(h.activity.feed(SEED_USERS.me, {})).toHaveLength(50);
    });

    it('walks the whole feed with cursor = last createdAt, with no repeats', () => {
      const all = h.activity.feed(SEED_USERS.me, { limit: 100 });
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 50; guard++) {
        const page = h.activity.feed(SEED_USERS.me, { limit: 4, cursor });
        if (page.length === 0) break;
        seen.push(...page.map((a) => a.id));
        cursor = page[page.length - 1].createdAt;
      }
      expect(seen).toEqual(all.map((a) => a.id));
    });

    it('returns nothing older than the oldest entry', () => {
      const all = h.activity.feed(SEED_USERS.me, { limit: 100 });
      const oldest = all[all.length - 1].createdAt;
      expect(h.activity.feed(SEED_USERS.me, { cursor: oldest })).toEqual([]);
    });
  });

  it('orders entries created in the same millisecond by insertion', () => {
    const when = new Date('2030-01-01T00:00:00.000Z');
    vi.useFakeTimers();
    vi.setSystemTime(when);
    try {
      for (const title of ['first', 'second', 'third']) {
        h.logger.log({
          tripId: SEED_IDS.tripBali,
          type: 'place_saved',
          actorMemberId: SEED_IDS.memberRydwan,
          title,
        });
      }
    } finally {
      vi.useRealTimers();
    }
    expect(h.activity.feed(SEED_USERS.me, { limit: 3 }).map((a) => a.title)).toEqual([
      'third',
      'second',
      'first',
    ]);
  });
});
