import { SEED_IDS, SEED_INVITE_CODE, SEED_USERS } from '../src/mock/seed.js';
import { type TestApp, createTestApp } from './support/app.js';

const ENVELOPE_KEYS = [
  'data',
  'error',
  'errorCode',
  'message',
  'statusCode',
  'validationErrors',
];
const UNKNOWN_UUID = '00000000-0000-4000-8000-00000000ffff';
const NEW_EXPENSE = '00000000-0000-4000-8000-0000000a0001';
const { tripBali: BALI } = SEED_IDS;

const validExpense = () => ({
  title: 'Taxi',
  totalAmount: 90_000,
  paidByMemberId: SEED_IDS.memberRydwan,
  date: '2026-12-03T10:00:00.000Z',
  splitMode: 'equal',
  splits: [
    { memberId: SEED_IDS.memberRydwan, amount: 30_000 },
    { memberId: SEED_IDS.memberFarhan, amount: 30_000 },
    { memberId: SEED_IDS.memberAlya, amount: 30_000 },
  ],
});

describe('SplitTrax mock API (e2e)', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(async () => {
    await t.close();
  });

  describe('envelope and errors', () => {
    it('GET /health wraps the payload in the shared envelope', async () => {
      const res = await t.http().get('/health').expect(200);
      expect(Object.keys(res.body).sort()).toEqual(ENVELOPE_KEYS);
      expect(res.body).toMatchObject({
        statusCode: 200,
        message: 'OK',
        error: null,
        errorCode: null,
        validationErrors: null,
        data: { status: 'ok', mock: true },
      });
    });

    it('reports the real status code for created resources', async () => {
      const res = await t.http().post('/splittrax/trips').send({ name: 'X' }).expect(201);
      expect(res.body.statusCode).toBe(201);
    });

    it('turns unknown routes into an envelope with data: null', async () => {
      const res = await t.http().get('/nope').expect(404);
      expect(Object.keys(res.body).sort()).toEqual(ENVELOPE_KEYS);
      expect(res.body).toMatchObject({
        statusCode: 404,
        error: 'Not Found',
        errorCode: 'HTTP_404',
        data: null,
      });
    });

    it('rejects malformed ids with 400', async () => {
      const res = await t.http().get('/splittrax/trips/not-a-uuid').expect(400);
      expect(res.body).toMatchObject({ statusCode: 400, data: null });
    });

    it('lists field errors with dotted paths on invalid bodies', async () => {
      const res = await t
        .http()
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send({
          ...validExpense(),
          title: '   ',
          splitMode: 'weird',
          items: [{ id: 'bad', name: 'Latte', qty: 0, price: -1 }],
        })
        .expect(400);

      expect(res.body).toMatchObject({
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
        message: 'Validation failed',
        data: null,
      });
      const fields = (res.body.validationErrors as { field: string }[]).map((e) => e.field);
      expect(fields).toEqual(
        expect.arrayContaining(['title', 'splitMode', 'items.0.id', 'items.0.qty', 'items.0.price']),
      );
    });

    it('rejects properties it does not know about', async () => {
      const res = await t
        .http()
        .post('/splittrax/trips')
        .send({ name: 'X', isAdmin: true })
        .expect(400);
      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    });

    it('rejects non-integer money', async () => {
      const res = await t
        .http()
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send({ ...validExpense(), totalAmount: 90_000.5 })
        .expect(400);
      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
    });
  });

  describe('mock auth', () => {
    it('defaults to the seeded user', async () => {
      const res = await t.http().get('/splittrax/trips').expect(200);
      expect(res.body.data).toHaveLength(3);
    });

    it('switches user with the x-mock-user-id header', async () => {
      const other = await t.http(SEED_USERS.other).get('/splittrax/trips').expect(200);
      expect(other.body.data).toHaveLength(1);
      expect(other.body.data[0].trip.id).toBe(SEED_IDS.tripOther);

      const nobody = await t.http('user-nobody').get('/splittrax/trips').expect(200);
      expect(nobody.body.data).toEqual([]);
    });

    it('hides other people’s trips behind a 404', async () => {
      const res = await t.http(SEED_USERS.other).get(`/splittrax/trips/${BALI}`).expect(404);
      expect(res.body.errorCode).toBe('TRIP_NOT_FOUND');
    });
  });

  describe('trips and members', () => {
    it('GET /splittrax/trips returns ledgers the Flutter app can map directly', async () => {
      const res = await t.http().get('/splittrax/trips').expect(200);
      const bali = res.body.data[0];
      expect(Object.keys(bali).sort()).toEqual(['expenses', 'members', 'settlements', 'trip']);
      expect(Object.keys(bali.trip).sort()).toEqual(
        [
          'cancelReason', 'canceledAt', 'canceledByMemberId', 'createdAt', 'createdByMemberId',
          'destination', 'endDate', 'id', 'lat', 'lng', 'name', 'startDate',
        ].sort(),
      );
      expect(Object.keys(bali.members[0]).sort()).toEqual(
        ['colorHex', 'displayName', 'id', 'isMe', 'leftAt', 'tripId', 'userId'].sort(),
      );
      expect(Object.keys(bali.expenses[0]).sort()).toEqual(
        [
          'date', 'id', 'items', 'paidByMemberId', 'receiptImagePath', 'serviceAmount',
          'splitMode', 'splits', 'taxAmount', 'title', 'totalAmount', 'tripId',
          'updatedAt', 'voidReason', 'voidedAt', 'voidedByMemberId',
        ].sort(),
      );
      expect(Object.keys(bali.settlements[0]).sort()).toEqual(
        [
          'amount', 'createdAt', 'fromMemberId', 'id', 'toMemberId', 'tripId',
          'voidReason', 'voidedAt', 'voidedByMemberId',
        ].sort(),
      );
    });

    it('creates a trip, trimming the name', async () => {
      const res = await t
        .http()
        .post('/splittrax/trips')
        .send({ name: '  Trip to Lombok  ', destination: 'Lombok', creatorName: 'Sari' })
        .expect(201);
      expect(res.body.data).toMatchObject({ name: 'Trip to Lombok', destination: 'Lombok' });

      const ledger = await t.http().get(`/splittrax/trips/${res.body.data.id}`).expect(200);
      expect(ledger.body.data.members).toMatchObject([{ displayName: 'Sari', isMe: true }]);
    });

    it('accepts explicit nulls for optional fields (what Dart sends)', async () => {
      await t
        .http()
        .post('/splittrax/trips')
        .send({ name: 'X', destination: null, lat: null, lng: null, startDate: null, endDate: null })
        .expect(201);
    });

    it('rejects a blank name and bad coordinates', async () => {
      await t.http().post('/splittrax/trips').send({ name: '   ' }).expect(400);
      await t.http().post('/splittrax/trips').send({ name: 'X', lat: 123, lng: 0 }).expect(400);
      const half = await t.http().post('/splittrax/trips').send({ name: 'X', lat: 1 }).expect(422);
      expect(half.body.errorCode).toBe('INVALID_COORDINATES');
    });

    it('adds a member (201) and removes an unused one (200, data null)', async () => {
      const added = await t
        .http()
        .post(`/splittrax/trips/${BALI}/members`)
        .send({ displayName: 'Citra' })
        .expect(201);
      expect(added.body.data).toMatchObject({ displayName: 'Citra', userId: null, isMe: false });

      const removed = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/members/${added.body.data.id}`)
        .expect(200);
      expect(removed.body).toMatchObject({ statusCode: 200, data: null });
    });

    it('maps member rules to stable error codes', async () => {
      const self = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/members/${SEED_IDS.memberRydwan}`)
        .expect(400);
      expect(self.body.errorCode).toBe('CANNOT_REMOVE_SELF');

      const busy = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/members/${SEED_IDS.memberDika}`)
        .expect(409);
      expect(busy.body.errorCode).toBe('MEMBER_HAS_EXPENSES');

      const missing = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/members/${UNKNOWN_UUID}`)
        .expect(404);
      expect(missing.body.errorCode).toBe('MEMBER_NOT_FOUND');
    });

    it('rejects an invalid member color', async () => {
      await t
        .http()
        .post(`/splittrax/trips/${BALI}/members`)
        .send({ displayName: 'Citra', colorHex: 'purple' })
        .expect(400);
    });
  });

  describe('invites', () => {
    it('creates an invite for a placeholder', async () => {
      const res = await t
        .http()
        .post(`/splittrax/trips/${BALI}/invites`)
        .send({ memberId: SEED_IDS.memberDika })
        .expect(201);
      expect(res.body.data).toMatchObject({
        tripId: BALI,
        memberId: SEED_IDS.memberDika,
      });
      expect(res.body.data.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    });

    it('previews publicly, without any auth header', async () => {
      const res = await t.http('user-stranger').get(`/splittrax/invites/${SEED_INVITE_CODE}`).expect(200);
      expect(res.body.data).toMatchObject({
        trip: { name: 'Trip to Bali' },
        member: { displayName: 'Farhan', userId: null },
        memberCount: 4,
        invite: { code: SEED_INVITE_CODE },
      });
    });

    it('maps invite failures to 404 / 410 / 409', async () => {
      const unknown = await t.http().get('/splittrax/invites/NOPE2345').expect(404);
      expect(unknown.body.errorCode).toBe('INVITE_NOT_FOUND');

      t.store.invites[0].expiresAt = new Date(Date.now() - 1000).toISOString();
      const expired = await t.http().get(`/splittrax/invites/${SEED_INVITE_CODE}`).expect(410);
      expect(expired.body.errorCode).toBe('INVITE_EXPIRED');

      t.store.invites[0].expiresAt = new Date(Date.now() + 60_000).toISOString();
      await t.http('user-farhan').post(`/splittrax/invites/${SEED_INVITE_CODE}/claim`).send({}).expect(200);
      const claimed = await t.http().get(`/splittrax/invites/${SEED_INVITE_CODE}`).expect(409);
      expect(claimed.body.errorCode).toBe('INVITE_ALREADY_CLAIMED');
    });

    it('claim returns the trip id with 200', async () => {
      const res = await t
        .http('user-farhan')
        .post(`/splittrax/invites/${SEED_INVITE_CODE}/claim`)
        .send({})
        .expect(200);
      expect(res.body.data).toEqual({ tripId: BALI });
    });

    it('lets a newcomer join under a new name', async () => {
      await t
        .http('user-newbie')
        .post(`/splittrax/invites/${SEED_INVITE_CODE}/claim`)
        .send({ newMemberName: '  Newbie ' })
        .expect(200);
      const ledger = await t.http('user-newbie').get(`/splittrax/trips/${BALI}`).expect(200);
      expect(ledger.body.data.members.find((m: { isMe: boolean }) => m.isMe).displayName).toBe('Newbie');
    });

    it('stops existing members from claiming', async () => {
      const res = await t
        .http(SEED_USERS.alya)
        .post(`/splittrax/invites/${SEED_INVITE_CODE}/claim`)
        .send({})
        .expect(409);
      expect(res.body.errorCode).toBe('ALREADY_MEMBER');
    });
  });

  describe('expenses', () => {
    it('upserts with PUT (200) and returns the stored expense', async () => {
      const res = await t
        .http()
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send(validExpense())
        .expect(200);
      expect(res.body.data).toMatchObject({ id: NEW_EXPENSE, totalAmount: 90_000, taxAmount: 0 });

      const again = await t
        .http()
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send({ ...validExpense(), title: 'Taxi v2' })
        .expect(200);
      expect(again.body.data.title).toBe('Taxi v2');

      const ledger = await t.http().get(`/splittrax/trips/${BALI}`).expect(200);
      expect(ledger.body.data.expenses.filter((e: { id: string }) => e.id === NEW_EXPENSE)).toHaveLength(1);
    });

    it('answers 422 with a stable code when splits do not add up', async () => {
      const res = await t
        .http()
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send({ ...validExpense(), totalAmount: 100_000 })
        .expect(422);
      expect(res.body).toMatchObject({ errorCode: 'SPLIT_TOTAL_MISMATCH', data: null });
    });

    it('deletes (200, data null) and then 404s', async () => {
      const del = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/expenses/${SEED_IDS.expenseDinner}`)
        .expect(200);
      expect(del.body.data).toBeNull();
      const again = await t
        .http()
        .delete(`/splittrax/trips/${BALI}/expenses/${SEED_IDS.expenseDinner}`)
        .expect(404);
      expect(again.body.errorCode).toBe('EXPENSE_NOT_FOUND');
    });

    it('blocks non-members', async () => {
      await t
        .http(SEED_USERS.other)
        .put(`/splittrax/trips/${BALI}/expenses/${NEW_EXPENSE}`)
        .send(validExpense())
        .expect(404);
    });
  });

  describe('settlements', () => {
    it('records a payment (201)', async () => {
      const res = await t
        .http()
        .post(`/splittrax/trips/${BALI}/settlements`)
        .send({ fromMemberId: SEED_IDS.memberFarhan, toMemberId: SEED_IDS.memberRydwan, amount: 50_000 })
        .expect(201);
      expect(res.body.data).toMatchObject({ amount: 50_000, tripId: BALI });
    });

    it.each([
      ['zero amount', { amount: 0 }, 400],
      ['negative amount', { amount: -5 }, 400],
      ['fractional amount', { amount: 1.5 }, 400],
      ['same member', { toMemberId: SEED_IDS.memberFarhan }, 422],
    ])('rejects %s', async (_label, patch, status) => {
      await t
        .http()
        .post(`/splittrax/trips/${BALI}/settlements`)
        .send({
          fromMemberId: SEED_IDS.memberFarhan,
          toMemberId: SEED_IDS.memberRydwan,
          amount: 10_000,
          ...patch,
        })
        .expect(status);
    });
  });

  describe('places', () => {
    it('lists, saves (201), refuses duplicates (409) and removes (200)', async () => {
      const list = await t.http().get(`/splittrax/trips/${BALI}/places`).expect(200);
      expect(list.body.data).toHaveLength(2);

      const saved = await t
        .http()
        .post(`/splittrax/trips/${BALI}/places`)
        .send({ placeRef: 'fake:tegalalang', name: 'Tegalalang Rice Terrace', category: 'attractions' })
        .expect(201);
      expect(saved.body.data.savedByMemberId).toBe(SEED_IDS.memberRydwan);

      const dup = await t
        .http()
        .post(`/splittrax/trips/${BALI}/places`)
        .send({ placeRef: 'fake:tegalalang', name: 'Tegalalang Rice Terrace', category: 'attractions' })
        .expect(409);
      expect(dup.body.errorCode).toBe('PLACE_ALREADY_SAVED');

      await t.http().delete(`/splittrax/trips/${BALI}/places/${saved.body.data.id}`).expect(200);
      const after = await t.http().get(`/splittrax/trips/${BALI}/places`).expect(200);
      expect(after.body.data).toHaveLength(2);
    });

    it('rejects an unknown category', async () => {
      await t
        .http()
        .post(`/splittrax/trips/${BALI}/places`)
        .send({ placeRef: 'x', name: 'X', category: 'spa' })
        .expect(400);
    });
  });

  describe('activity', () => {
    it('returns a plain array of entries, newest first', async () => {
      const res = await t.http().get('/splittrax/activity?limit=100').expect(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      const times = res.body.data.map((a: { createdAt: string }) => Date.parse(a.createdAt));
      expect(times).toEqual([...times].sort((a: number, b: number) => b - a));
    });

    it('pages with limit and cursor', async () => {
      const first = await t.http().get('/splittrax/activity?limit=3').expect(200);
      expect(first.body.data).toHaveLength(3);
      const cursor = first.body.data[2].createdAt;
      const next = await t.http().get(`/splittrax/activity?limit=3&cursor=${encodeURIComponent(cursor)}`).expect(200);
      expect(next.body.data).toHaveLength(3);
      const firstIds = new Set(first.body.data.map((a: { id: string }) => a.id));
      expect(next.body.data.every((a: { id: string }) => !firstIds.has(a.id))).toBe(true);
    });

    it.each([['limit=0'], ['limit=101'], ['limit=abc'], ['cursor=yesterday'], ['foo=bar']])(
      'rejects bad query %s',
      async (qs) => {
        const res = await t.http().get(`/splittrax/activity?${qs}`).expect(400);
        expect(res.body.errorCode).toBe('VALIDATION_ERROR');
      },
    );

    it('only shows the caller’s trips', async () => {
      const res = await t.http(SEED_USERS.other).get('/splittrax/activity').expect(200);
      expect(res.body.data.every((a: { tripId: string }) => a.tripId === SEED_IDS.tripOther)).toBe(true);
    });
  });
});
