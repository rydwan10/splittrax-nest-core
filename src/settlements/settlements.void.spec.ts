import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

const MISSING = '00000000-0000-4000-8000-0000000f0001';
const {
  tripBali,
  tripLombok,
  memberRydwan: RYDWAN,
  memberAlya: ALYA,
  memberFarhan: FARHAN,
  memberRydwanLombok: RYDWAN_LOMBOK,
  memberSasha: SASHA,
  memberTomi: TOMI,
  settlementAlya,
  settlementSashaVoided,
} = SEED_IDS;

describe('Settlements: void, restore and canceled trips', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const find = (id: string) => h.store.settlements.find((s) => s.id === id)!;

  describe('void', () => {
    it('lets the member who paid void it, keeping the row', () => {
      const s = h.settlements.void(tripBali, SEED_USERS.alya, settlementAlya, ' Wrong amount ');
      expect(s).toMatchObject({
        id: settlementAlya,
        voidedByMemberId: ALYA,
        voidReason: 'Wrong amount',
      });
      expect(Date.parse(s.voidedAt!)).not.toBeNaN();
      expect(h.store.settlements.some((x) => x.id === settlementAlya)).toBe(true);
    });

    it('lets the admin void a payment a placeholder made', () => {
      const made = h.settlements.create(tripBali, SEED_USERS.me, {
        fromMemberId: FARHAN,
        toMemberId: RYDWAN,
        amount: 50_000,
      });
      const s = h.settlements.void(tripBali, SEED_USERS.me, made.id);
      expect(s).toMatchObject({ voidedByMemberId: RYDWAN, voidReason: null });
    });

    it('is forbidden for a member who is neither the payer nor the admin', () => {
      const made = h.settlements.create(tripBali, SEED_USERS.me, {
        fromMemberId: FARHAN,
        toMemberId: RYDWAN,
        amount: 50_000,
      });
      expectApiError(
        () => h.settlements.void(tripBali, SEED_USERS.alya, made.id),
        403,
        'FORBIDDEN_ACTION',
      );
      expect(find(made.id).voidedAt).toBeNull();
    });

    it('refuses a second void (409 ALREADY_VOIDED)', () => {
      expectApiError(
        () => h.settlements.void(tripLombok, SEED_USERS.me, settlementSashaVoided),
        409,
        'ALREADY_VOIDED',
      );
    });

    it('404s for an unknown payment, another trip’s payment and a non-member', () => {
      expectApiError(
        () => h.settlements.void(tripBali, SEED_USERS.me, MISSING),
        404,
        'SETTLEMENT_NOT_FOUND',
      );
      expectApiError(
        () => h.settlements.void(tripBali, SEED_USERS.me, settlementSashaVoided),
        404,
        'SETTLEMENT_NOT_FOUND',
      );
      expectApiError(
        () => h.settlements.void(tripBali, SEED_USERS.other, settlementAlya),
        404,
        'TRIP_NOT_FOUND',
      );
    });

    it('logs settlement_voided with the recipient and amount, and the entry still links', () => {
      h.settlements.void(tripBali, SEED_USERS.alya, settlementAlya);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'settlement_voided',
        actorName: 'Alya',
        title: 'Rydwan',
        amount: 75_000,
        refExists: true,
      });
    });
  });

  describe('restore', () => {
    it('lets the admin put a voided payment back and logs settlement_restored', () => {
      const s = h.settlements.restore(tripLombok, SEED_USERS.me, settlementSashaVoided);
      expect(s).toMatchObject({
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
      });
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'settlement_restored',
        title: 'Rydwan',
        refExists: true,
      });
    });

    it('refuses a payment that is not voided (409 NOT_VOIDED)', () => {
      expectApiError(
        () => h.settlements.restore(tripBali, SEED_USERS.me, settlementAlya),
        409,
        'NOT_VOIDED',
      );
    });

    it('is forbidden for a member who is neither the payer nor the admin', () => {
      const made = h.settlements.create(tripBali, SEED_USERS.me, {
        fromMemberId: FARHAN,
        toMemberId: RYDWAN,
        amount: 50_000,
      });
      h.settlements.void(tripBali, SEED_USERS.me, made.id);
      expectApiError(
        () => h.settlements.restore(tripBali, SEED_USERS.alya, made.id),
        403,
        'FORBIDDEN_ACTION',
      );
      expect(find(made.id).voidedAt).not.toBeNull();
    });
  });

  describe('canceled trip', () => {
    it('still records payments, so debts can be settled', () => {
      const s = h.settlements.create(tripLombok, SEED_USERS.me, {
        fromMemberId: SASHA,
        toMemberId: RYDWAN_LOMBOK,
        amount: 200_000,
      });
      expect(s).toMatchObject({ voidedAt: null, amount: 200_000 });
    });

    it('accepts a payment from a member who left', () => {
      const s = h.settlements.create(tripLombok, SEED_USERS.me, {
        fromMemberId: TOMI,
        toMemberId: RYDWAN_LOMBOK,
        amount: 200_000,
      });
      expect(s.fromMemberId).toBe(TOMI);
    });
  });
});
