import type { MockStore } from './mock-store.js';
import type {
  ExpenseRecord,
  MemberRecord,
  SettlementRecord,
  TripRecord,
} from './models.js';

/**
 * JSON shapes returned to the Flutter app. Field names match the Dart
 * entities (`Trip`, `TripMember`, `Expense`, `Settlement`) so the remote
 * datasources can map them one-to-one.
 */

export const tripDto = (t: TripRecord) => ({ ...t });

/** `isMe` is per viewer, so it is computed here and never stored. */
export const memberDto = (m: MemberRecord, viewerUserId: string) => ({
  id: m.id,
  tripId: m.tripId,
  displayName: m.displayName,
  userId: m.userId,
  colorHex: m.colorHex,
  isMe: m.userId !== null && m.userId === viewerUserId,
  leftAt: m.leftAt,
});

export const expenseDto = (e: ExpenseRecord) => ({
  ...e,
  items: e.items.map((i) => ({ ...i, assigneeIds: [...i.assigneeIds] })),
  splits: e.splits.map((s) => ({ ...s })),
});

export const settlementDto = (s: SettlementRecord) => ({ ...s });

/** A trip with every row needed to compute balances (`TripLedgerDto`). */
export function ledgerDto(
  store: MockStore,
  trip: TripRecord,
  viewerUserId: string,
) {
  return {
    trip: tripDto(trip),
    members: store.members
      .filter((m) => m.tripId === trip.id)
      .map((m) => memberDto(m, viewerUserId)),
    // Newest first, like the Flutter ledger.
    expenses: store.expenses
      .filter((e) => e.tripId === trip.id)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .map(expenseDto),
    settlements: store.settlements
      .filter((s) => s.tripId === trip.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(settlementDto),
  };
}
