import type { UpsertExpenseDto } from './dto/expense.dto.js';
import { SEED_IDS, SEED_USERS } from '../mock/seed.js';
import { createHarness, expectApiError } from '../../test/support/harness.js';

const NEW_ID = '00000000-0000-4000-8000-0000000a0001';
const ITEM_A = '00000000-0000-4000-8000-0000000b0001';
const ITEM_B = '00000000-0000-4000-8000-0000000b0002';
const { memberRydwan: RYDWAN, memberFarhan: FARHAN, memberAlya: ALYA } = SEED_IDS;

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

describe('ExpensesService', () => {
  let h: ReturnType<typeof createHarness>;
  beforeEach(() => {
    h = createHarness();
  });

  const put = (dto: UpsertExpenseDto, id = NEW_ID, user: string = SEED_USERS.me) =>
    h.expenses.upsert(SEED_IDS.tripBali, user, id, dto);

  describe('upsert', () => {
    it('creates an expense and logs expense_added', () => {
      const e = put(equalDto());
      expect(e).toMatchObject({
        id: NEW_ID,
        tripId: SEED_IDS.tripBali,
        totalAmount: 90_000,
        taxAmount: 0,
        serviceAmount: 0,
        receiptImagePath: null,
        items: [],
      });
      expect(h.store.expenses.filter((x) => x.id === NEW_ID)).toHaveLength(1);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'expense_added',
        title: 'Taxi',
        amount: 90_000,
        refId: NEW_ID,
        refExists: true,
      });
    });

    it('replaces an existing expense in place and logs expense_updated', () => {
      put(equalDto());
      const updated = put(
        equalDto({
          title: 'Taxi (airport)',
          totalAmount: 60_000,
          splits: [
            { memberId: RYDWAN, amount: 30_000 },
            { memberId: FARHAN, amount: 30_000 },
          ],
        }),
      );
      expect(updated.title).toBe('Taxi (airport)');
      expect(h.store.expenses.filter((x) => x.id === NEW_ID)).toHaveLength(1);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0].type).toBe('expense_updated');
    });

    it('stores a by-item split with assignees, tax and service', () => {
      const e = put({
        title: 'Cafe',
        totalAmount: 121_000,
        paidByMemberId: RYDWAN,
        date: '2026-12-03T10:00:00.000Z',
        splitMode: 'by_item',
        taxAmount: 11_000,
        serviceAmount: 0,
        items: [
          { id: ITEM_A, name: 'Latte', qty: 1, price: 40_000, assigneeIds: [RYDWAN] },
          { id: ITEM_B, name: 'Pasta', qty: 1, price: 70_000, assigneeIds: [FARHAN] },
        ],
        splits: [
          { memberId: RYDWAN, amount: 44_000 },
          { memberId: FARHAN, amount: 77_000 },
        ],
      });
      expect(e.items.map((i) => i.assigneeIds)).toEqual([[RYDWAN], [FARHAN]]);
      expect(e.taxAmount).toBe(11_000);
    });

    it('does not let callers mutate stored rows through the response', () => {
      const e = put(equalDto());
      e.splits[0].amount = 1;
      expect(h.store.expenses.find((x) => x.id === NEW_ID)!.splits[0].amount).toBe(30_000);
    });

    it('lets any trip member edit (shared ledger)', () => {
      put(equalDto());
      const edited = put(equalDto({ title: 'Edited by Alya' }), NEW_ID, SEED_USERS.alya);
      expect(edited.title).toBe('Edited by Alya');
    });
  });

  describe('validation rules', () => {
    it('rejects splits that do not add up to the total', () => {
      expectApiError(
        () => put(equalDto({ totalAmount: 100_000 })),
        422,
        'SPLIT_TOTAL_MISMATCH',
      );
    });

    it('rejects a payer outside the trip', () => {
      expectApiError(
        () => put(equalDto({ paidByMemberId: SEED_IDS.memberBima })),
        422,
        'UNKNOWN_MEMBER',
      );
    });

    it('rejects a split member outside the trip', () => {
      expectApiError(
        () =>
          put(
            equalDto({
              splits: [
                { memberId: RYDWAN, amount: 45_000 },
                { memberId: SEED_IDS.memberBima, amount: 45_000 },
              ],
            }),
          ),
        422,
        'UNKNOWN_MEMBER',
      );
    });

    it('rejects the same member twice in splits', () => {
      expectApiError(
        () =>
          put(
            equalDto({
              splits: [
                { memberId: RYDWAN, amount: 45_000 },
                { memberId: RYDWAN, amount: 45_000 },
              ],
            }),
          ),
        422,
        'DUPLICATE_SPLIT_MEMBER',
      );
    });

    it('rejects tax plus service above the total', () => {
      expectApiError(
        () => put(equalDto({ taxAmount: 60_000, serviceAmount: 40_000 })),
        422,
        'INVALID_TAX_SERVICE',
      );
    });

    it('requires items for a by-item split', () => {
      expectApiError(() => put(equalDto({ splitMode: 'by_item' })), 422, 'ITEMS_REQUIRED');
    });

    it('requires every item to have an assignee', () => {
      expectApiError(
        () =>
          put(
            equalDto({
              splitMode: 'by_item',
              items: [{ id: ITEM_A, name: 'Latte', qty: 1, price: 90_000, assigneeIds: [] }],
            }),
          ),
        422,
        'ITEM_UNASSIGNED',
      );
    });

    it('rejects duplicate item ids and unknown assignees', () => {
      const item = { id: ITEM_A, name: 'Latte', qty: 1, price: 10, assigneeIds: [RYDWAN] };
      expectApiError(() => put(equalDto({ items: [item, item] })), 422, 'DUPLICATE_ITEM_ID');
      expectApiError(
        () =>
          put(equalDto({ items: [{ ...item, assigneeIds: [SEED_IDS.memberBima] }] })),
        422,
        'UNKNOWN_MEMBER',
      );
    });

    it('does not save or log anything when validation fails', () => {
      const before = [h.store.expenses.length, h.store.activity.length];
      expectApiError(() => put(equalDto({ totalAmount: 1 })), 422, 'SPLIT_TOTAL_MISMATCH');
      expect([h.store.expenses.length, h.store.activity.length]).toEqual(before);
    });
  });

  describe('access control', () => {
    it('404s for non-members', () => {
      expectApiError(() => put(equalDto(), NEW_ID, SEED_USERS.other), 404, 'TRIP_NOT_FOUND');
    });

    it('409s when the id belongs to another trip', () => {
      expectApiError(
        () => put(equalDto(), SEED_IDS.expenseBandung),
        409,
        'EXPENSE_ID_CONFLICT',
      );
    });
  });

  describe('remove', () => {
    it('deletes and logs expense_deleted with a dangling ref', () => {
      h.expenses.remove(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.expenseDinner);
      expect(h.store.expenses.some((e) => e.id === SEED_IDS.expenseDinner)).toBe(false);
      expect(h.activity.feed(SEED_USERS.me, { limit: 1 })[0]).toMatchObject({
        type: 'expense_deleted',
        title: 'Dinner at Jimbaran',
        amount: 400_000,
        refExists: false,
      });
    });

    it('marks the earlier expense_added entry as no longer existing', () => {
      h.expenses.remove(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.expenseDinner);
      const added = h.activity
        .feed(SEED_USERS.me, { limit: 100 })
        .find((a) => a.type === 'expense_added' && a.refId === SEED_IDS.expenseDinner);
      expect(added?.refExists).toBe(false);
    });

    it('404s for a missing expense or one in another trip', () => {
      expectApiError(
        () => h.expenses.remove(SEED_IDS.tripBali, SEED_USERS.me, NEW_ID),
        404,
        'EXPENSE_NOT_FOUND',
      );
      expectApiError(
        () => h.expenses.remove(SEED_IDS.tripBali, SEED_USERS.me, SEED_IDS.expenseBandung),
        404,
        'EXPENSE_NOT_FOUND',
      );
    });

    it('is forbidden for non-members', () => {
      expectApiError(
        () => h.expenses.remove(SEED_IDS.tripBali, SEED_USERS.other, SEED_IDS.expenseDinner),
        404,
        'TRIP_NOT_FOUND',
      );
    });
  });
});
