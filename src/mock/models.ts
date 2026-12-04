/** Plain records held by the in-memory mock store. Dates are ISO strings. */

export const SPLIT_MODES = ['equal', 'by_item', 'custom'] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const PLACE_CATEGORIES = [
  'food',
  'cafe',
  'attractions',
  'nightlife',
] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export type ActivityType =
  | 'trip_created'
  | 'member_added'
  | 'member_removed'
  | 'member_joined'
  | 'expense_added'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_added'
  | 'place_saved'
  | 'expense_voided'
  | 'expense_restored'
  | 'settlement_voided'
  | 'settlement_restored'
  | 'trip_canceled'
  | 'trip_reopened'
  | 'member_left'
  | 'member_rejoined';

export interface TripRecord {
  id: string;
  name: string;
  destination: string | null;
  lat: number | null;
  lng: number | null;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  /** The trip's one admin: the member who created it. */
  createdByMemberId: string;
  /**
   * Cancelling is the only stored status. Planned, active, ended and settled
   * are derived by the client from dates and balances, never stored.
   */
  canceledAt: string | null;
  canceledByMemberId: string | null;
  cancelReason: string | null;
}

export interface MemberRecord {
  id: string;
  tripId: string;
  displayName: string;
  /** Null until someone claims the placeholder through an invite. */
  userId: string | null;
  colorHex: string;
  /** Set while the member has left: still in history and balances. */
  leftAt: string | null;
}

export interface ExpenseItemRecord {
  id: string;
  name: string;
  qty: number;
  /** Unit price in IDR. */
  price: number;
  assigneeIds: string[];
}

export interface ExpenseSplitRecord {
  memberId: string;
  amount: number;
}

export interface ExpenseRecord {
  id: string;
  tripId: string;
  title: string;
  totalAmount: number;
  paidByMemberId: string;
  receiptImagePath: string | null;
  date: string;
  splitMode: SplitMode;
  taxAmount: number;
  serviceAmount: number;
  items: ExpenseItemRecord[];
  splits: ExpenseSplitRecord[];
  /** Set on create, edit, void and restore (drives "balances changed"). */
  updatedAt: string;
  /** A voided expense stays in history but balances ignore it. */
  voidedAt: string | null;
  voidedByMemberId: string | null;
  voidReason: string | null;
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  createdAt: string;
  voidedAt: string | null;
  voidedByMemberId: string | null;
  voidReason: string | null;
}

export interface SavedPlaceRecord {
  id: string;
  tripId: string;
  placeRef: string;
  name: string;
  category: PlaceCategory;
  savedByMemberId: string;
}

export interface InviteRecord {
  id: string;
  tripId: string;
  code: string;
  memberId: string;
  expiresAt: string;
}

export interface ActivityRecord {
  id: string;
  tripId: string;
  type: ActivityType;
  actorMemberId: string;
  /** Snapshot: expense title, member name, recipient, place or trip name. */
  title: string;
  amount: number | null;
  refId: string | null;
  createdAt: string;
}

export interface MockState {
  trips: TripRecord[];
  members: MemberRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  places: SavedPlaceRecord[];
  invites: InviteRecord[];
  activity: ActivityRecord[];
}

/** Same palette as the Flutter app's `MemberColors.palette`. */
export const MEMBER_PALETTE = [
  '#FFD95A',
  '#9CD5FF',
  '#FFB3C7',
  '#A8EBC4',
  '#CBBEFF',
  '#FF9F8A',
  '#8C9BFF',
] as const;

/** First palette color not used yet, cycling once all are taken. */
export function nextMemberColor(used: Iterable<string>): string {
  const usedSet = new Set([...used].map((c) => c.toUpperCase()));
  for (const color of MEMBER_PALETTE) {
    if (!usedSet.has(color)) return color;
  }
  return MEMBER_PALETTE[usedSet.size % MEMBER_PALETTE.length];
}

/** Same alphabet as the Flutter app's `Ids.inviteCode` (no 0/O/1/I). */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 8;
export const INVITE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;
