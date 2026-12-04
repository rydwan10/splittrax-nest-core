import { allocateEqual, allocateProportional, itemWeights } from '../common/money-allocator.js';
import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';
import type { UpsertExpenseDto } from './dto/expense.dto.js';

const NEW_ID = '00000000-0000-4000-8000-0000000d0001';
const ITEM_A = '00000000-0000-4000-8000-0000000e0001';
const ITEM_B = '00000000-0000-4000-8000-0000000e0002';
const {
  tripBali,
  tripLombok,
  memberRydwan: RYDWAN,
  memberFarhan: FARHAN,
  memberAlya: ALYA,
  memberDika: DIKA,
  memberRydwanLombok: RYDWAN_LOMBOK,
  memberSasha: SASHA,
  memberTomi: TOMI,
  expenseDinner,
  expenseScooter,
  expenseSnacks,
  expenseHotel,
  expenseHotelDuplicate,
} = SEED_IDS;

const equalDto = (over: Partial<UpsertExpenseDto> = {}): UpsertExpenseDto => ({
  title: 'Taxi',
  totalAmount: 90_000,
  paidByMemberId: RYDWAN,
  date: '2026-12-03T10:00:00.000Z',
  splitMode: 'equal',
  splits: [
    { memberId: RYDWAN, amount: 30_000 },
    { memberId: FARHAN, amount: 30_000 },
    { memberId: ALYA, amount: 30_000 },
  ],
  ...over,
});

describe('Expenses: void, restore and the negative-case rules', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const find = (id: string) => h.store.expenses.find((e) => e.id === id)!;

  describe('void', () => {
    it('lets the payer void, keeping the row with who, when and why', () => {
      const before = find(expenseSnacks).updatedAt;
      const e = h.expenses.void(tripBali, SEED_USERS.alya, expenseSnacks, '  Refunded  ');

      expect(e).toMatchObject({
        id: expenseSnacks,
        voidedByMemberId: ALYA,
        voidReason: 'Refunded',
      });
      expect(Date.parse(e.voidedAt!)).not.toBeNaN();
      expect(Date.parse(e.updatedAt)).toBeGreaterThanOrEqual(Date.parse(before));
      expect(h.store.expenses.some((x) => x.id === expenseSnacks)).toBe(true);
    });

    it('lets the admin void an expense a placeholder paid', () => {
      const e = h.expenses.void(tripBali, SEED_USERS.me, expenseScooter);
      expect(e).toMatchObject({ voidedByMemberId: RYDWAN, voidReason: null });
    });

    it('is forbidden for a member who is neither payer nor admin', () => {
      expectApiError(
        () => h.expenses.void(tripBali, SEED_USERS.alya, expenseDinner),
        403,
        'FORBIDDEN_ACTION',
      );
      expect(find(expenseDinner).voidedAt).toBeNull();
    });

    it('refuses a second void (409 ALREADY_VOIDED), before any permission check', () => {
      h.expenses.void(tripBali, SEED_USERS.me, expenseDinner);
      expectApiError(
        () => h.expenses.void(tripBali, SEED_USERS.alya, expenseDinner),
        409,
        'ALREADY_VOIDED',
      );
    });

    it('404s for an unknown expense and for another trip’s expense', () => {
      expectApiError(
        () => h.expenses.void(tripBali, SEED_USERS.me, NEW_ID),
        404,
        'EXPENSE_NOT_FOUND',
      );
      expectApiError(
        () => h.expenses.void(tripBali, SEED_USERS.me, expenseHotel),
        404,
        'EXPENSE_NOT_FOUND',
      );
    });

    it('404s for a non-member', () => {
      expectApiError(
        () => h.expenses.void(tripBali, SEED_USERS.other, expenseDinner),
        404,
        'TRIP_NOT_FOUND',
      );
    });

    it('works in a canceled trip', () => {
      const e = h.expenses.void(tripLombok, SEED_USERS.me, expenseHotel, 'Wrong amount');
      expect(e.voidedAt).not.toBeNull();
    });

    it('logs expense_voided with the amount, and the entry still links', () => {
      h.expenses.void(tripBali, SEED_USERS.me, expenseDinner);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'expense_voided',
        title: 'Dinner at Jimbaran',
        amount: 400_000,
        refExists: true,
      });
    });
  });

  describe('restore', () => {
    it('clears the void and logs expense_restored', () => {
      h.expenses.void(tripBali, SEED_USERS.me, expenseDinner, 'Oops');
      const e = h.expenses.restore(tripBali, SEED_USERS.me, expenseDinner);
      expect(e).toMatchObject({
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
      });
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'expense_restored',
        refExists: true,
      });
    });

    it('lets the admin restore what the payer voided', () => {
      h.expenses.void(tripBali, SEED_USERS.alya, expenseSnacks);
      expect(h.expenses.restore(tripBali, SEED_USERS.me, expenseSnacks).voidedAt).toBeNull();
    });

    it('refuses something that is not voided (409 NOT_VOIDED)', () => {
      expectApiError(
        () => h.expenses.restore(tripBali, SEED_USERS.me, expenseDinner),
        409,
        'NOT_VOIDED',
      );
    });

    it('is forbidden for a member who is neither payer nor admin', () => {
      h.expenses.void(tripBali, SEED_USERS.me, expenseDinner);
      expectApiError(
        () => h.expenses.restore(tripBali, SEED_USERS.alya, expenseDinner),
        403,
        'FORBIDDEN_ACTION',
      );
    });
  });

  describe('editing', () => {
    it('refuses to edit a voided expense (409 ALREADY_VOIDED)', () => {
      expectApiError(
        () =>
          h.expenses.upsert(
            tripLombok,
            SEED_USERS.me,
            expenseHotelDuplicate,
            equalDto({
              paidByMemberId: RYDWAN_LOMBOK,
              totalAmount: 600_000,
              splits: [
                { memberId: RYDWAN_LOMBOK, amount: 300_000 },
                { memberId: SASHA, amount: 300_000 },
              ],
            }),
          ),
        409,
        'ALREADY_VOIDED',
      );
    });

    it('bumps updatedAt on an edit', () => {
      const before = find(expenseSnacks).updatedAt;
      const e = h.expenses.upsert(
        tripBali,
        SEED_USERS.me,
        expenseSnacks,
        equalDto({
          title: 'Snacks',
          totalAmount: 120_000,
          paidByMemberId: ALYA,
          splits: [
            { memberId: RYDWAN, amount: 40_000 },
            { memberId: ALYA, amount: 40_000 },
            { memberId: DIKA, amount: 40_000 },
          ],
        }),
      );
      expect(Date.parse(e.updatedAt)).toBeGreaterThan(Date.parse(before));
      expect(e.voidedAt).toBeNull();
    });
  });

  describe('canceled trip', () => {
    const lombokDto = (): UpsertExpenseDto =>
      equalDto({
        paidByMemberId: RYDWAN_LOMBOK,
        totalAmount: 100_000,
        splits: [
          { memberId: RYDWAN_LOMBOK, amount: 50_000 },
          { memberId: SASHA, amount: 50_000 },
        ],
      });

    it('refuses a new expense (409 TRIP_CANCELED)', () => {
      expectApiError(
        () => h.expenses.upsert(tripLombok, SEED_USERS.me, NEW_ID, lombokDto()),
        409,
        'TRIP_CANCELED',
      );
    });

    it('still allows editing an existing expense', () => {
      const e = h.expenses.upsert(
        tripLombok,
        SEED_USERS.me,
        expenseHotel,
        equalDto({
          title: 'Hotel deposit (corrected)',
          totalAmount: 600_000,
          paidByMemberId: RYDWAN_LOMBOK,
          splits: [
            { memberId: RYDWAN_LOMBOK, amount: 200_000 },
            { memberId: SASHA, amount: 200_000 },
            { memberId: TOMI, amount: 200_000 },
          ],
        }),
      );
      expect(e.title).toBe('Hotel deposit (corrected)');
    });

    it('allows the same upsert again as a retry once it exists', () => {
      h.trips.reopen(tripLombok, SEED_USERS.me);
      h.expenses.upsert(tripLombok, SEED_USERS.me, NEW_ID, lombokDto());
      h.trips.cancel(tripLombok, SEED_USERS.me);
      expect(
        h.expenses.upsert(tripLombok, SEED_USERS.me, NEW_ID, lombokDto()).id,
      ).toBe(NEW_ID);
    });
  });

  describe('members who left', () => {
    beforeEach(() => {
      h.trips.leave(tripBali, SEED_USERS.me, DIKA);
    });

    it('can not join a new expense as a participant (422 MEMBER_LEFT)', () => {
      expectApiError(
        () =>
          h.expenses.upsert(
            tripBali,
            SEED_USERS.me,
            NEW_ID,
            equalDto({
              totalAmount: 60_000,
              splits: [
                { memberId: RYDWAN, amount: 30_000 },
                { memberId: DIKA, amount: 30_000 },
              ],
            }),
          ),
        422,
        'MEMBER_LEFT',
      );
    });

    it('can not be the payer or an item assignee of a new expense', () => {
      expectApiError(
        () =>
          h.expenses.upsert(
            tripBali,
            SEED_USERS.me,
            NEW_ID,
            equalDto({
              paidByMemberId: DIKA,
              totalAmount: 60_000,
              splits: [
                { memberId: RYDWAN, amount: 30_000 },
                { memberId: FARHAN, amount: 30_000 },
              ],
            }),
          ),
        422,
        'MEMBER_LEFT',
      );
      expectApiError(
        () =>
          h.expenses.upsert(
            tripBali,
            SEED_USERS.me,
            NEW_ID,
            equalDto({
              splitMode: 'by_item',
              totalAmount: 20_000,
              items: [{ id: ITEM_A, name: 'Tea', qty: 1, price: 20_000, assigneeIds: [DIKA] }],
              splits: [{ memberId: RYDWAN, amount: 20_000 }],
            }),
          ),
        422,
        'MEMBER_LEFT',
      );
    });

    it('may stay in an expense they were already part of', () => {
      const e = h.expenses.upsert(
        tripBali,
        SEED_USERS.me,
        expenseSnacks,
        equalDto({
          title: 'Snacks and drinks',
          totalAmount: 120_000,
          paidByMemberId: ALYA,
          splits: [
            { memberId: RYDWAN, amount: 40_000 },
            { memberId: ALYA, amount: 40_000 },
            { memberId: DIKA, amount: 40_000 },
          ],
        }),
      );
      expect(e.splits).toHaveLength(3);
    });

    it('can not be added to an existing expense they were not part of', () => {
      // Snacks was shared by Rydwan, Alya and Dika, so Farhan is a newcomer.
      h.trips.leave(tripBali, SEED_USERS.me, FARHAN);
      expectApiError(
        () =>
          h.expenses.upsert(
            tripBali,
            SEED_USERS.me,
            expenseSnacks,
            equalDto({
              title: 'Snacks and drinks',
              totalAmount: 120_000,
              paidByMemberId: ALYA,
              splits: [
                { memberId: RYDWAN, amount: 30_000 },
                { memberId: ALYA, amount: 30_000 },
                { memberId: DIKA, amount: 30_000 },
                { memberId: FARHAN, amount: 30_000 },
              ],
            }),
          ),
        422,
        'MEMBER_LEFT',
      );
    });

    it('rejoining makes them selectable again', () => {
      h.trips.rejoin(tripBali, SEED_USERS.me, DIKA);
      const e = h.expenses.upsert(
        tripBali,
        SEED_USERS.me,
        NEW_ID,
        equalDto({
          totalAmount: 60_000,
          splits: [
            { memberId: RYDWAN, amount: 30_000 },
            { memberId: DIKA, amount: 30_000 },
          ],
        }),
      );
      expect(e.splits).toHaveLength(2);
    });
  });

  describe('rounding rule', () => {
    const put = (dto: UpsertExpenseDto) =>
      h.expenses.upsert(tripBali, SEED_USERS.me, NEW_ID, dto);

    it('accepts any rounding of an equal split within one rupiah', () => {
      const members = [RYDWAN, FARHAN, ALYA];
      members.forEach((extra, index) => {
        const splits = members.map((memberId) => ({
          memberId,
          amount: 33_333 + (memberId === extra ? 1 : 0),
        }));
        const id = NEW_ID.slice(0, -1) + String(index + 1);
        expect(
          h.expenses.upsert(
            tripBali,
            SEED_USERS.me,
            id,
            equalDto({ totalAmount: 100_000, splits }),
          ).totalAmount,
        ).toBe(100_000);
      });
    });

    it('accepts the client rule’s own output for equal splits', () => {
      const order = [RYDWAN, FARHAN, ALYA];
      const shares = allocateEqual(100_001, order, ALYA, order);
      const e = put(
        equalDto({
          totalAmount: 100_001,
          paidByMemberId: ALYA,
          splits: [...shares].map(([memberId, amount]) => ({ memberId, amount })),
        }),
      );
      expect(e.splits.reduce((s, x) => s + x.amount, 0)).toBe(100_001);
    });

    it('rejects a lopsided equal split even when it sums correctly (422)', () => {
      expectApiError(
        () =>
          put(
            equalDto({
              totalAmount: 100_000,
              splits: [
                { memberId: RYDWAN, amount: 40_000 },
                { memberId: FARHAN, amount: 30_000 },
                { memberId: ALYA, amount: 30_000 },
              ],
            }),
          ),
        422,
        'SPLIT_NOT_PROPORTIONAL',
      );
    });

    it('accepts a tiny total where later participants get nothing', () => {
      const e = put(
        equalDto({
          totalAmount: 2,
          splits: [
            { memberId: RYDWAN, amount: 1 },
            { memberId: FARHAN, amount: 1 },
          ],
        }),
      );
      expect(e.splits).toHaveLength(2);
    });

    const byItem = (shares: Map<string, number>, total: number): UpsertExpenseDto => ({
      title: 'Dinner',
      totalAmount: total,
      paidByMemberId: RYDWAN,
      date: '2026-12-03T10:00:00.000Z',
      splitMode: 'by_item',
      taxAmount: 10_000,
      serviceAmount: 5_000,
      items: [
        { id: ITEM_A, name: 'Steak', qty: 1, price: 100_000, assigneeIds: [RYDWAN] },
        { id: ITEM_B, name: 'Fries', qty: 2, price: 25_000, assigneeIds: [FARHAN, ALYA] },
      ],
      splits: [...shares].map(([memberId, amount]) => ({ memberId, amount })),
    });
    const items = [
      { qty: 1, price: 100_000, assigneeIds: [RYDWAN] },
      { qty: 2, price: 25_000, assigneeIds: [FARHAN, ALYA] },
    ];

    it('shares tax and service in proportion for by-item splits', () => {
      const total = 165_000;
      const shares = allocateProportional(total, itemWeights(items), RYDWAN, [RYDWAN, FARHAN, ALYA]);
      expect(Object.fromEntries(shares)).toEqual({
        [RYDWAN]: 110_000,
        [FARHAN]: 27_500,
        [ALYA]: 27_500,
      });
      expect(put(byItem(shares, total)).totalAmount).toBe(total);
    });

    it('rejects a by-item split that ignores the proportions (tax not shared)', () => {
      // Tax and service dumped on the payer instead of shared in proportion.
      const wrong = new Map([
        [RYDWAN, 115_000],
        [FARHAN, 25_000],
        [ALYA, 25_000],
      ]);
      expectApiError(() => put(byItem(wrong, 165_000)), 422, 'SPLIT_NOT_PROPORTIONAL');
    });

    it('rejects a by-item split that leaves out someone with a real share', () => {
      expectApiError(
        () =>
          put(
            byItem(
              new Map([
                [RYDWAN, 137_500],
                [FARHAN, 27_500],
              ]),
              165_000,
            ),
          ),
        422,
        'SPLIT_NOT_PROPORTIONAL',
      );
    });

    it('does not check custom splits beyond their sum', () => {
      const e = put(
        equalDto({
          splitMode: 'custom',
          totalAmount: 100_000,
          splits: [
            { memberId: RYDWAN, amount: 70_000 },
            { memberId: FARHAN, amount: 30_000 },
          ],
        }),
      );
      expect(e.splitMode).toBe('custom');
    });
  });
});
