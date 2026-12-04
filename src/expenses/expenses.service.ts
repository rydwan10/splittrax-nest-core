import { Injectable } from '@nestjs/common';
import {
  conflict,
  forbidden,
  notFound,
  unprocessable,
} from '../common/api-error.js';
import { cleanReason } from '../common/dto/reason.dto.js';
import { itemWeights, shareBounds } from '../common/money-allocator.js';
import { ActivityLogger } from '../mock/activity-logger.service.js';
import { MockStore } from '../mock/mock-store.js';
import type {
  ExpenseRecord,
  MemberRecord,
  TripRecord,
} from '../mock/models.js';
import { expenseDto } from '../mock/serializers.js';
import { TripAccessService } from '../mock/trip-access.service.js';
import type { UpsertExpenseDto } from './dto/expense.dto.js';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly store: MockStore,
    private readonly access: TripAccessService,
    private readonly activity: ActivityLogger,
  ) {}

  /**
   * Create or replace an expense with its items and splits. A new expense is
   * refused in a canceled trip, and a voided expense can't be edited.
   */
  upsert(
    tripId: string,
    userId: string,
    expenseId: string,
    dto: UpsertExpenseDto,
  ) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const members = this.access.membersOf(tripId);
    const memberIds = new Set(members.map((m) => m.id));

    const existing = this.store.expenses.find((e) => e.id === expenseId);
    if (existing && existing.tripId !== tripId) {
      throw conflict('EXPENSE_ID_CONFLICT', 'That id belongs to another trip');
    }
    if (!existing) {
      this.access.requireNotCanceled(trip);
    } else if (existing.voidedAt !== null) {
      throw conflict('ALREADY_VOIDED', 'A voided expense can not be edited');
    }

    // Members who left can't join new expenses; an edit may keep the ones
    // the expense already had.
    const kept = existing ? referencedMembers(existing) : new Set<string>();
    const blocked = new Set(
      members.filter((m) => m.leftAt !== null && !kept.has(m.id)).map((m) => m.id),
    );

    const record = this.validate(expenseId, tripId, dto, memberIds, blocked);
    if (existing) {
      Object.assign(existing, record);
    } else {
      this.store.expenses.push(record);
    }

    this.activity.log({
      tripId,
      type: existing ? 'expense_updated' : 'expense_added',
      actorMemberId: me.id,
      title: record.title,
      amount: record.totalAmount,
      refId: record.id,
    });
    return expenseDto(record);
  }

  remove(tripId: string, userId: string, expenseId: string): void {
    const { me } = this.access.requireMember(tripId, userId);
    const expense = this.requireExpense(tripId, expenseId);

    this.store.expenses = this.store.expenses.filter((e) => e.id !== expenseId);
    this.activity.log({
      tripId,
      type: 'expense_deleted',
      actorMemberId: me.id,
      title: expense.title,
      amount: expense.totalAmount,
      refId: expense.id,
    });
  }

  /**
   * Takes an expense out of the balances. It stays in history with who voided
   * it, when and why. Allowed for the payer or the trip admin, also in a
   * canceled trip.
   */
  void(tripId: string, userId: string, expenseId: string, reason?: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const expense = this.requireExpense(tripId, expenseId);
    if (expense.voidedAt !== null) {
      throw conflict('ALREADY_VOIDED', 'This expense is already voided');
    }
    this.requirePayerOrAdmin(trip, me, expense);

    const now = new Date().toISOString();
    expense.voidedAt = now;
    expense.voidedByMemberId = me.id;
    expense.voidReason = cleanReason(reason);
    expense.updatedAt = now;
    this.activity.log({
      tripId,
      type: 'expense_voided',
      actorMemberId: me.id,
      title: expense.title,
      amount: expense.totalAmount,
      refId: expense.id,
    });
    return expenseDto(expense);
  }

  /** Puts a voided expense back into the balances. */
  restore(tripId: string, userId: string, expenseId: string) {
    const { trip, me } = this.access.requireMember(tripId, userId);
    const expense = this.requireExpense(tripId, expenseId);
    if (expense.voidedAt === null) {
      throw conflict('NOT_VOIDED', "This expense isn't voided");
    }
    this.requirePayerOrAdmin(trip, me, expense);

    expense.voidedAt = null;
    expense.voidedByMemberId = null;
    expense.voidReason = null;
    expense.updatedAt = new Date().toISOString();
    this.activity.log({
      tripId,
      type: 'expense_restored',
      actorMemberId: me.id,
      title: expense.title,
      amount: expense.totalAmount,
      refId: expense.id,
    });
    return expenseDto(expense);
  }

  private requireExpense(tripId: string, expenseId: string): ExpenseRecord {
    const expense = this.store.expenses.find(
      (e) => e.id === expenseId && e.tripId === tripId,
    );
    if (!expense) throw notFound('EXPENSE_NOT_FOUND', 'Expense not found');
    return expense;
  }

  /** The admin may also act for placeholders, who can't act themselves. */
  private requirePayerOrAdmin(
    trip: TripRecord,
    me: MemberRecord,
    expense: ExpenseRecord,
  ): void {
    if (me.id !== expense.paidByMemberId && !this.access.isAdmin(trip, me)) {
      throw forbidden();
    }
  }

  /** Business rules beyond field validation; throws 422 on the first break. */
  private validate(
    id: string,
    tripId: string,
    dto: UpsertExpenseDto,
    memberIds: Set<string>,
    leftMemberIds: Set<string>,
  ): ExpenseRecord {
    const items = dto.items ?? [];
    const tax = dto.taxAmount ?? 0;
    const service = dto.serviceAmount ?? 0;

    if (!memberIds.has(dto.paidByMemberId)) {
      throw unprocessable('UNKNOWN_MEMBER', 'The payer is not in this trip');
    }

    const splitMembers = new Set<string>();
    let splitSum = 0;
    for (const s of dto.splits) {
      if (!memberIds.has(s.memberId)) {
        throw unprocessable('UNKNOWN_MEMBER', 'A split member is not in this trip');
      }
      if (splitMembers.has(s.memberId)) {
        throw unprocessable(
          'DUPLICATE_SPLIT_MEMBER',
          'A member appears twice in splits',
        );
      }
      splitMembers.add(s.memberId);
      splitSum += s.amount;
    }
    if (splitSum !== dto.totalAmount) {
      throw unprocessable(
        'SPLIT_TOTAL_MISMATCH',
        `Splits add up to ${splitSum} but the total is ${dto.totalAmount}`,
      );
    }

    if (tax + service > dto.totalAmount) {
      throw unprocessable(
        'INVALID_TAX_SERVICE',
        'Tax and service charge exceed the total',
      );
    }

    const itemIds = new Set<string>();
    for (const item of items) {
      if (itemIds.has(item.id)) {
        throw unprocessable('DUPLICATE_ITEM_ID', 'Item ids must be unique');
      }
      itemIds.add(item.id);
      for (const a of item.assigneeIds ?? []) {
        if (!memberIds.has(a)) {
          throw unprocessable(
            'UNKNOWN_MEMBER',
            'An item assignee is not in this trip',
          );
        }
      }
    }

    if (dto.splitMode === 'by_item') {
      if (items.length === 0) {
        throw unprocessable('ITEMS_REQUIRED', 'A by-item split needs items');
      }
      if (items.some((i) => (i.assigneeIds ?? []).length === 0)) {
        throw unprocessable(
          'ITEM_UNASSIGNED',
          'Every item needs at least one assignee',
        );
      }
    }

    const referenced = referencedMembers({
      paidByMemberId: dto.paidByMemberId,
      splits: dto.splits,
      items: items.map((i) => ({ assigneeIds: i.assigneeIds ?? [] })),
    });
    if ([...referenced].some((m) => leftMemberIds.has(m))) {
      throw unprocessable(
        'MEMBER_LEFT',
        'A member who left the trip can not join a new expense',
      );
    }

    this.assertRoundingRule(dto, items);

    const now = new Date().toISOString();
    return {
      id,
      tripId,
      title: dto.title,
      totalAmount: dto.totalAmount,
      paidByMemberId: dto.paidByMemberId,
      receiptImagePath: dto.receiptImagePath ?? null,
      date: dto.date,
      splitMode: dto.splitMode,
      taxAmount: tax,
      serviceAmount: service,
      items: items.map((i) => ({
        id: i.id,
        name: i.name,
        qty: i.qty,
        price: i.price,
        assigneeIds: [...(i.assigneeIds ?? [])],
      })),
      splits: dto.splits.map((s) => ({ memberId: s.memberId, amount: s.amount })),
      updatedAt: now,
      voidedAt: null,
      voidedByMemberId: null,
      voidReason: null,
    };
  }

  /**
   * Equal and by-item splits share the total in proportion to a weight each
   * (1 per person, or the person's part of the item lines). Rounding to whole
   * rupiah may move a share by at most one rupiah, so every share must be the
   * exact amount rounded down or up (see `money-allocator.ts`). Custom splits
   * carry no weights and are only checked for their sum.
   */
  private assertRoundingRule(
    dto: UpsertExpenseDto,
    items: NonNullable<UpsertExpenseDto['items']>,
  ): void {
    if (dto.splitMode === 'custom') return;

    const weights =
      dto.splitMode === 'equal'
        ? new Map(dto.splits.map((s) => [s.memberId, 1n] as const))
        : itemWeights(items);
    if ([...weights.values()].every((w) => w === 0n)) return;

    const bounds = shareBounds(dto.totalAmount, weights);
    for (const s of dto.splits) {
      const b = bounds.get(s.memberId) ?? { min: 0, max: 0 };
      if (s.amount < b.min || s.amount > b.max) {
        throw unprocessable(
          'SPLIT_NOT_PROPORTIONAL',
          `Share ${s.amount} for member ${s.memberId} must be between ${b.min} and ${b.max}`,
        );
      }
    }
    const given = new Set(dto.splits.map((s) => s.memberId));
    for (const [memberId, b] of bounds) {
      if (b.min > 0 && !given.has(memberId)) {
        throw unprocessable(
          'SPLIT_NOT_PROPORTIONAL',
          `Member ${memberId} must get at least ${b.min}`,
        );
      }
    }
  }
}

/** Everyone an expense pays for, shares in or assigns to an item. */
function referencedMembers(e: {
  paidByMemberId: string;
  splits: ReadonlyArray<{ memberId: string }>;
  items: ReadonlyArray<{ assigneeIds: readonly string[] }>;
}): Set<string> {
  const ids = new Set<string>([e.paidByMemberId]);
  for (const s of e.splits) ids.add(s.memberId);
  for (const i of e.items) for (const a of i.assigneeIds) ids.add(a);
  return ids;
}
