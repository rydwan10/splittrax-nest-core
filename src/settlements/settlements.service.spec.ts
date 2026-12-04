import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

const { memberRydwan: RYDWAN, memberFarhan: FARHAN } = SEED_IDS;

describe('SettlementsService', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const create = (dto: Parameters<typeof h.settlements.create>[2], user: string = SEED_USERS.me) =>
    h.settlements.create(SEED_IDS.tripBali, user, dto);

  it('records the payment and logs settlement_added for the payer', () => {
    const s = create({ fromMemberId: FARHAN, toMemberId: RYDWAN, amount: 100_000 });
    expect(s).toMatchObject({
      tripId: SEED_IDS.tripBali,
      fromMemberId: FARHAN,
      toMemberId: RYDWAN,
      amount: 100_000,
    });
    expect(h.store.settlements.filter((x) => x.tripId === SEED_IDS.tripBali)).toHaveLength(2);

    expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
      type: 'settlement_added',
      actorName: 'Farhan',
      title: 'Rydwan',
      amount: 100_000,
      refExists: true,
    });
  });

  it('uses the client id and is idempotent on retry', () => {
    const id = '00000000-0000-4000-8000-0000000c0001';
    const first = create({ id, fromMemberId: FARHAN, toMemberId: RYDWAN, amount: 5_000 });
    const second = create({ id, fromMemberId: FARHAN, toMemberId: RYDWAN, amount: 5_000 });
    expect(first.id).toBe(id);
    expect(second).toEqual(first);
    expect(h.store.settlements.filter((s) => s.id === id)).toHaveLength(1);
    expect(h.store.activity.filter((a) => a.refId === id)).toHaveLength(1);
  });

  it('409s when the client id belongs to another trip', () => {
    // settlementAlya is a Bali settlement; reusing its id in Bandung must fail.
    expectApiError(
      () =>
        h.settlements.create(SEED_IDS.tripBandung, SEED_USERS.me, {
          id: SEED_IDS.settlementAlya,
          fromMemberId: SEED_IDS.memberBima,
          toMemberId: SEED_IDS.memberRydwanBandung,
          amount: 1,
        }),
      409,
      'SETTLEMENT_ID_CONFLICT',
    );
  });

  it('rejects settling with yourself', () => {
    expectApiError(
      () => create({ fromMemberId: FARHAN, toMemberId: FARHAN, amount: 10 }),
      422,
      'SAME_MEMBER',
    );
  });

  it('rejects members outside the trip', () => {
    expectApiError(
      () => create({ fromMemberId: SEED_IDS.memberBima, toMemberId: RYDWAN, amount: 10 }),
      422,
      'UNKNOWN_MEMBER',
    );
  });

  it('is forbidden for non-members', () => {
    expectApiError(
      () => create({ fromMemberId: FARHAN, toMemberId: RYDWAN, amount: 10 }, SEED_USERS.other),
      404,
      'TRIP_NOT_FOUND',
    );
  });
});
