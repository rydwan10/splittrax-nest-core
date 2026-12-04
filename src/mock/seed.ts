import type {
  ActivityRecord,
  ActivityType,
  MockState,
} from './models.js';
import { INVITE_VALIDITY_MS } from './models.js';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

/** Users the mock auth header can impersonate. */
export const SEED_USERS = {
  me: 'user-me',
  alya: 'user-alya',
  other: 'user-other',
} as const;

export const SEED_INVITE_CODE = 'FARHAN23';

/** Stable ids so tests and the Flutter app can rely on them. */
export const SEED_IDS = {
  tripBali: uuid(1),
  tripBandung: uuid(2),
  tripOther: uuid(3),
  tripLombok: uuid(4),
  memberRydwan: uuid(11),
  memberFarhan: uuid(12),
  memberAlya: uuid(13),
  memberDika: uuid(14),
  memberRydwanBandung: uuid(22),
  memberBima: uuid(21),
  memberStranger: uuid(31),
  memberRydwanLombok: uuid(41),
  memberSasha: uuid(42),
  memberTomi: uuid(43),
  expenseDinner: uuid(101),
  expenseScooter: uuid(102),
  expenseSnacks: uuid(103),
  expenseCafe: uuid(104),
  expenseBandung: uuid(105),
  expenseHotel: uuid(106),
  expenseHotelDuplicate: uuid(107),
  settlementAlya: uuid(201),
  settlementSashaVoided: uuid(202),
  placeWarung: uuid(301),
  placeBeach: uuid(302),
  inviteFarhan: uuid(401),
} as const;

/**
 * Builds a fresh, internally consistent dataset (every expense's splits sum
 * to its total). "me" owns a Bali trip with three friends, one of whom
 * (Farhan) has a pending invite, plus a small Bandung trip. A third trip
 * belongs to somebody else so access control can be tested.
 */
export function buildSeed(now: Date = new Date()): MockState {
  const ago = (days: number, hours = 0) =>
    new Date(
      now.getTime() - days * 86_400_000 - hours * 3_600_000,
    ).toISOString();
  const date = (iso: string) => iso;

  const S = SEED_IDS;

  const activity: ActivityRecord[] = [];
  const log = (
    n: number,
    type: ActivityType,
    tripId: string,
    actorMemberId: string,
    title: string,
    createdAt: string,
    amount: number | null = null,
    refId: string | null = null,
  ) =>
    activity.push({
      id: uuid(500 + n),
      tripId,
      type,
      actorMemberId,
      title,
      amount,
      refId,
      createdAt,
    });

  log(1, 'trip_created', S.tripBali, S.memberRydwan, 'Trip to Bali', ago(10), null, S.tripBali);
  log(2, 'member_added', S.tripBali, S.memberRydwan, 'Farhan', ago(10, -1), null, S.memberFarhan);
  log(3, 'member_added', S.tripBali, S.memberRydwan, 'Alya', ago(10, -2), null, S.memberAlya);
  log(4, 'member_added', S.tripBali, S.memberRydwan, 'Dika', ago(10, -3), null, S.memberDika);
  log(5, 'expense_added', S.tripBali, S.memberRydwan, 'Dinner at Jimbaran', ago(6), 400_000, S.expenseDinner);
  log(6, 'expense_added', S.tripBali, S.memberDika, 'Scooter rental', ago(5), 250_000, S.expenseScooter);
  log(7, 'expense_added', S.tripBali, S.memberAlya, 'Snacks and drinks', ago(3), 120_000, S.expenseSnacks);
  log(8, 'expense_added', S.tripBali, S.memberRydwan, 'Cafe in Canggu', ago(2), 180_000, S.expenseCafe);
  log(9, 'settlement_added', S.tripBali, S.memberAlya, 'Rydwan', ago(1), 75_000, S.settlementAlya);
  log(10, 'place_saved', S.tripBali, S.memberRydwan, 'Warung Babi Guling', ago(1, 2), null, S.placeWarung);
  log(11, 'place_saved', S.tripBali, S.memberAlya, 'Melasti Beach', ago(0, 5), null, S.placeBeach);
  log(12, 'trip_created', S.tripBandung, S.memberRydwan, 'Weekend in Bandung', ago(20), null, S.tripBandung);
  log(13, 'expense_added', S.tripBandung, S.memberRydwan, 'Lunch', ago(19), 150_000, S.expenseBandung);
  log(14, 'trip_created', S.tripLombok, S.memberRydwanLombok, 'Lombok Getaway', ago(25), null, S.tripLombok);
  log(15, 'member_added', S.tripLombok, S.memberRydwanLombok, 'Sasha', ago(25, -1), null, S.memberSasha);
  log(16, 'member_added', S.tripLombok, S.memberRydwanLombok, 'Tomi', ago(25, -2), null, S.memberTomi);
  log(17, 'expense_added', S.tripLombok, S.memberRydwanLombok, 'Hotel deposit', ago(6), 600_000, S.expenseHotel);
  log(18, 'expense_added', S.tripLombok, S.memberSasha, 'Hotel deposit (duplicate)', ago(6, -1), 600_000, S.expenseHotelDuplicate);
  log(19, 'expense_voided', S.tripLombok, S.memberRydwanLombok, 'Hotel deposit (duplicate)', ago(5), 600_000, S.expenseHotelDuplicate);
  log(20, 'settlement_added', S.tripLombok, S.memberSasha, 'Rydwan', ago(4, 1), 200_000, S.settlementSashaVoided);
  log(21, 'settlement_voided', S.tripLombok, S.memberSasha, 'Rydwan', ago(4), 200_000, S.settlementSashaVoided);
  log(22, 'member_left', S.tripLombok, S.memberRydwanLombok, 'Tomi', ago(2), null, S.memberTomi);
  log(23, 'trip_canceled', S.tripLombok, S.memberRydwanLombok, 'Lombok Getaway', ago(1), null, S.tripLombok);

  return {
    trips: [
      {
        id: S.tripBali,
        name: 'Trip to Bali',
        destination: 'Bali, Indonesia',
        lat: -8.4095,
        lng: 115.1889,
        startDate: date(ago(8)),
        endDate: date(ago(-4)),
        createdAt: ago(10),
        createdByMemberId: S.memberRydwan,
        canceledAt: null,
        canceledByMemberId: null,
        cancelReason: null,
      },
      {
        id: S.tripBandung,
        name: 'Weekend in Bandung',
        destination: 'Bandung, Indonesia',
        lat: -6.9175,
        lng: 107.6191,
        startDate: null,
        endDate: null,
        createdAt: ago(20),
        createdByMemberId: S.memberRydwanBandung,
        canceledAt: null,
        canceledByMemberId: null,
        cancelReason: null,
      },
      {
        id: S.tripOther,
        name: "Someone else's trip",
        destination: null,
        lat: null,
        lng: null,
        startDate: null,
        endDate: null,
        createdAt: ago(15),
        createdByMemberId: S.memberStranger,
        canceledAt: null,
        canceledByMemberId: null,
        cancelReason: null,
      },
      // Canceled with an unsettled balance, a voided expense and payment, and
      // a member who left: the negative cases in one place.
      {
        id: S.tripLombok,
        name: 'Lombok Getaway',
        destination: 'Lombok, Indonesia',
        lat: -8.65,
        lng: 116.32,
        startDate: date(ago(-10)),
        endDate: date(ago(-13)),
        createdAt: ago(25),
        createdByMemberId: S.memberRydwanLombok,
        canceledAt: ago(1),
        canceledByMemberId: S.memberRydwanLombok,
        cancelReason: 'Flights got canceled',
      },
    ],
    members: [
      { id: S.memberRydwan, tripId: S.tripBali, displayName: 'Rydwan', userId: SEED_USERS.me, colorHex: '#FFD95A', leftAt: null },
      { id: S.memberFarhan, tripId: S.tripBali, displayName: 'Farhan', userId: null, colorHex: '#9CD5FF', leftAt: null },
      { id: S.memberAlya, tripId: S.tripBali, displayName: 'Alya', userId: SEED_USERS.alya, colorHex: '#FFB3C7', leftAt: null },
      { id: S.memberDika, tripId: S.tripBali, displayName: 'Dika', userId: null, colorHex: '#A8EBC4', leftAt: null },
      { id: S.memberRydwanBandung, tripId: S.tripBandung, displayName: 'Rydwan', userId: SEED_USERS.me, colorHex: '#FFD95A', leftAt: null },
      { id: S.memberBima, tripId: S.tripBandung, displayName: 'Bima', userId: null, colorHex: '#9CD5FF', leftAt: null },
      { id: S.memberStranger, tripId: S.tripOther, displayName: 'Stranger', userId: SEED_USERS.other, colorHex: '#FFD95A', leftAt: null },
      { id: S.memberRydwanLombok, tripId: S.tripLombok, displayName: 'Rydwan', userId: SEED_USERS.me, colorHex: '#FFD95A', leftAt: null },
      { id: S.memberSasha, tripId: S.tripLombok, displayName: 'Sasha', userId: null, colorHex: '#9CD5FF', leftAt: null },
      { id: S.memberTomi, tripId: S.tripLombok, displayName: 'Tomi', userId: null, colorHex: '#FFB3C7', leftAt: ago(2) },
    ],
    expenses: [
      {
        id: S.expenseDinner,
        tripId: S.tripBali,
        title: 'Dinner at Jimbaran',
        totalAmount: 400_000,
        paidByMemberId: S.memberRydwan,
        receiptImagePath: null,
        date: ago(6),
        updatedAt: ago(6),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'equal',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwan, amount: 100_000 },
          { memberId: S.memberFarhan, amount: 100_000 },
          { memberId: S.memberAlya, amount: 100_000 },
          { memberId: S.memberDika, amount: 100_000 },
        ],
      },
      {
        id: S.expenseScooter,
        tripId: S.tripBali,
        title: 'Scooter rental',
        totalAmount: 250_000,
        paidByMemberId: S.memberDika,
        receiptImagePath: null,
        date: ago(5),
        updatedAt: ago(5),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'custom',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwan, amount: 100_000 },
          { memberId: S.memberFarhan, amount: 50_000 },
          { memberId: S.memberAlya, amount: 50_000 },
          { memberId: S.memberDika, amount: 50_000 },
        ],
      },
      {
        id: S.expenseSnacks,
        tripId: S.tripBali,
        title: 'Snacks and drinks',
        totalAmount: 120_000,
        paidByMemberId: S.memberAlya,
        receiptImagePath: null,
        date: ago(3),
        updatedAt: ago(3),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'equal',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwan, amount: 40_000 },
          { memberId: S.memberAlya, amount: 40_000 },
          { memberId: S.memberDika, amount: 40_000 },
        ],
      },
      {
        id: S.expenseCafe,
        tripId: S.tripBali,
        title: 'Cafe in Canggu',
        totalAmount: 180_000,
        paidByMemberId: S.memberRydwan,
        receiptImagePath: null,
        date: ago(2),
        updatedAt: ago(2),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'by_item',
        taxAmount: 0,
        serviceAmount: 0,
        items: [
          { id: uuid(111), name: 'Latte', qty: 2, price: 35_000, assigneeIds: [S.memberRydwan, S.memberAlya] },
          { id: uuid(112), name: 'Pasta', qty: 1, price: 90_000, assigneeIds: [S.memberFarhan] },
          { id: uuid(113), name: 'Cake', qty: 1, price: 20_000, assigneeIds: [S.memberDika] },
        ],
        splits: [
          { memberId: S.memberRydwan, amount: 35_000 },
          { memberId: S.memberAlya, amount: 35_000 },
          { memberId: S.memberFarhan, amount: 90_000 },
          { memberId: S.memberDika, amount: 20_000 },
        ],
      },
      {
        id: S.expenseBandung,
        tripId: S.tripBandung,
        title: 'Lunch',
        totalAmount: 150_000,
        paidByMemberId: S.memberRydwanBandung,
        receiptImagePath: null,
        date: ago(19),
        updatedAt: ago(19),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'equal',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwanBandung, amount: 75_000 },
          { memberId: S.memberBima, amount: 75_000 },
        ],
      },
      {
        id: S.expenseHotel,
        tripId: S.tripLombok,
        title: 'Hotel deposit',
        totalAmount: 600_000,
        paidByMemberId: S.memberRydwanLombok,
        receiptImagePath: null,
        date: ago(6),
        updatedAt: ago(6),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
        splitMode: 'equal',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwanLombok, amount: 200_000 },
          { memberId: S.memberSasha, amount: 200_000 },
          { memberId: S.memberTomi, amount: 200_000 },
        ],
      },
      {
        id: S.expenseHotelDuplicate,
        tripId: S.tripLombok,
        title: 'Hotel deposit (duplicate)',
        totalAmount: 600_000,
        paidByMemberId: S.memberSasha,
        receiptImagePath: null,
        date: ago(6),
        updatedAt: ago(5),
        voidedAt: ago(5),
        voidedByMemberId: S.memberRydwanLombok,
        voidReason: 'Duplicate',
        splitMode: 'equal',
        taxAmount: 0,
        serviceAmount: 0,
        items: [],
        splits: [
          { memberId: S.memberRydwanLombok, amount: 200_000 },
          { memberId: S.memberSasha, amount: 200_000 },
          { memberId: S.memberTomi, amount: 200_000 },
        ],
      },
    ],
    settlements: [
      {
        id: S.settlementAlya,
        tripId: S.tripBali,
        fromMemberId: S.memberAlya,
        toMemberId: S.memberRydwan,
        amount: 75_000,
        createdAt: ago(1),
        voidedAt: null,
        voidedByMemberId: null,
        voidReason: null,
      },
      {
        id: S.settlementSashaVoided,
        tripId: S.tripLombok,
        fromMemberId: S.memberSasha,
        toMemberId: S.memberRydwanLombok,
        amount: 200_000,
        createdAt: ago(4, 1),
        voidedAt: ago(4),
        voidedByMemberId: S.memberSasha,
        voidReason: 'Recorded by mistake',
      },
    ],
    places: [
      {
        id: S.placeWarung,
        tripId: S.tripBali,
        placeRef: 'fake:warung-babi-guling',
        name: 'Warung Babi Guling',
        category: 'food',
        savedByMemberId: S.memberRydwan,
      },
      {
        id: S.placeBeach,
        tripId: S.tripBali,
        placeRef: 'fake:melasti-beach',
        name: 'Melasti Beach',
        category: 'attractions',
        savedByMemberId: S.memberAlya,
      },
    ],
    invites: [
      {
        id: S.inviteFarhan,
        tripId: S.tripBali,
        code: SEED_INVITE_CODE,
        memberId: S.memberFarhan,
        expiresAt: new Date(now.getTime() + INVITE_VALIDITY_MS).toISOString(),
      },
    ],
    activity,
  };
}
