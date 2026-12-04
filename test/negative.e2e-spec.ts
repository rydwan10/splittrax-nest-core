import { randomUUID } from 'node:crypto';
import { type TestApp, createTestApp } from './support/app.js';

/**
 * The negative cases end to end with two "phones": a trip is canceled, an
 * expense and a payment are voided, a member leaves, and an empty trip is
 * deleted. Starts from empty accounts (no seed trips).
 */
describe('Negative cases (e2e)', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(async () => {
    await t.close();
  });

  const sari = () => t.http('user-sari');
  const budi = () => t.http('user-budi');

  /** Sari (admin) and Budi (claimed) and Citra (placeholder) in one trip. */
  async function setup() {
    const trip = (
      await sari()
        .post('/splittrax/trips')
        .send({ name: 'Trip to Lombok', creatorName: 'Sari' })
        .expect(201)
    ).body.data;
    const budiMember = (
      await sari()
        .post(`/splittrax/trips/${trip.id}/members`)
        .send({ displayName: 'Budi' })
        .expect(201)
    ).body.data;
    const citra = (
      await sari()
        .post(`/splittrax/trips/${trip.id}/members`)
        .send({ displayName: 'Citra' })
        .expect(201)
    ).body.data;
    const invite = (
      await sari()
        .post(`/splittrax/trips/${trip.id}/invites`)
        .send({ memberId: budiMember.id })
        .expect(201)
    ).body.data;
    await budi().post(`/splittrax/invites/${invite.code}/claim`).send({}).expect(200);

    const sariMember = (
      await sari().get(`/splittrax/trips/${trip.id}`).expect(200)
    ).body.data.members.find((m: { isMe: boolean }) => m.isMe);
    return { trip, sariMember, budiMember, citra };
  }

  const hotel = (paidBy: string, members: string[], total = 300_000) => ({
    title: 'Hotel deposit',
    totalAmount: total,
    paidByMemberId: paidBy,
    date: new Date().toISOString(),
    splitMode: 'equal',
    splits: members.map((memberId) => ({ memberId, amount: total / members.length })),
  });

  it('plays out cancel, void, leave and delete', async () => {
    const { trip, sariMember, budiMember, citra } = await setup();
    const all = [sariMember.id, budiMember.id, citra.id];
    const base = `/splittrax/trips/${trip.id}`;

    // Sari pays the deposit; Budi pays the same one again by mistake.
    const sariExpense = randomUUID();
    const budiExpense = randomUUID();
    await sari().put(`${base}/expenses/${sariExpense}`).send(hotel(sariMember.id, all)).expect(200);
    const created = await budi()
      .put(`${base}/expenses/${budiExpense}`)
      .send(hotel(budiMember.id, all))
      .expect(200);
    expect(created.body.data).toMatchObject({ voidedAt: null, voidReason: null });

    // Budi voids his own with a reason. Sari's is not his to void.
    const voided = await budi()
      .post(`${base}/expenses/${budiExpense}/void`)
      .send({ reason: '  Duplicate  ' })
      .expect(200);
    expect(voided.body.data).toMatchObject({
      id: budiExpense,
      voidedByMemberId: budiMember.id,
      voidReason: 'Duplicate',
    });
    const forbidden = await budi().post(`${base}/expenses/${sariExpense}/void`).send({}).expect(403);
    expect(forbidden.body).toMatchObject({ statusCode: 403, errorCode: 'FORBIDDEN_ACTION' });
    await budi().post(`${base}/expenses/${budiExpense}/void`).send({}).expect(409);

    // The voided expense stays in the ledger for everyone.
    const ledger = (await sari().get(base).expect(200)).body.data;
    expect(ledger.expenses).toHaveLength(2);
    expect(
      ledger.expenses.filter((e: { voidedAt: string | null }) => e.voidedAt !== null),
    ).toHaveLength(1);

    // A payment is recorded, then voided with no body at all.
    const payment = (
      await budi()
        .post(`${base}/settlements`)
        .send({ fromMemberId: budiMember.id, toMemberId: sariMember.id, amount: 100_000 })
        .expect(201)
    ).body.data;
    const voidedPayment = await budi().post(`${base}/settlements/${payment.id}/void`).expect(200);
    expect(voidedPayment.body.data).toMatchObject({ id: payment.id, voidReason: null });
    expect(voidedPayment.body.data.voidedAt).toEqual(expect.any(String));
    await sari().post(`${base}/settlements/${payment.id}/restore`).expect(200);
    await sari().post(`${base}/settlements/${payment.id}/restore`).expect(409);

    // Only the admin cancels. Debts stay; new things are refused.
    await budi().post(`${base}/cancel`).send({}).expect(403);
    const canceled = await sari().post(`${base}/cancel`).send({ reason: 'Flights got canceled' }).expect(200);
    expect(canceled.body.data).toMatchObject({
      canceledByMemberId: sariMember.id,
      cancelReason: 'Flights got canceled',
    });
    const refused = await budi()
      .put(`${base}/expenses/${randomUUID()}`)
      .send(hotel(budiMember.id, all))
      .expect(409);
    expect(refused.body.errorCode).toBe('TRIP_CANCELED');
    expect(
      (await sari().post(`${base}/members`).send({ displayName: 'Dewi' }).expect(409)).body.errorCode,
    ).toBe('TRIP_CANCELED');

    // Settling and editing still work while canceled.
    await budi()
      .post(`${base}/settlements`)
      .send({ fromMemberId: budiMember.id, toMemberId: sariMember.id, amount: 50_000 })
      .expect(201);
    await sari()
      .put(`${base}/expenses/${sariExpense}`)
      .send({ ...hotel(sariMember.id, all), title: 'Hotel deposit (fixed)' })
      .expect(200);

    // A trip with records can't be deleted, only canceled.
    const notEmpty = await sari().delete(base).expect(409);
    expect(notEmpty.body.errorCode).toBe('TRIP_NOT_EMPTY');

    // Reopen, then Citra (a placeholder with a share) leaves the trip.
    await sari().post(`${base}/reopen`).expect(200);
    await sari().post(`${base}/reopen`).expect(403);
    const left = await sari().post(`${base}/members/${citra.id}/leave`).expect(200);
    expect(left.body.data).toMatchObject({ id: citra.id, leftAt: expect.any(String) });
    await sari().post(`${base}/members/${citra.id}/leave`).expect(403);

    const tooLate = await sari()
      .put(`${base}/expenses/${randomUUID()}`)
      .send(hotel(sariMember.id, all))
      .expect(422);
    expect(tooLate.body.errorCode).toBe('MEMBER_LEFT');

    await sari().post(`${base}/members/${citra.id}/rejoin`).expect(200);
    await sari()
      .put(`${base}/expenses/${randomUUID()}`)
      .send(hotel(sariMember.id, all))
      .expect(200);

    // The activity feed tells the whole story, and voided items still link.
    const feed = (await sari().get('/splittrax/activity?limit=100').expect(200)).body.data;
    const types = feed.map((a: { type: string }) => a.type);
    for (const type of [
      'expense_voided',
      'settlement_voided',
      'settlement_restored',
      'trip_canceled',
      'trip_reopened',
      'member_left',
      'member_rejoined',
    ]) {
      expect(types).toContain(type);
    }
    const voidEntry = feed.find((a: { type: string }) => a.type === 'expense_voided');
    expect(voidEntry).toMatchObject({ refId: budiExpense, refExists: true });
  });

  it('deletes an empty trip and nothing is left behind', async () => {
    const trip = (
      await sari().post('/splittrax/trips').send({ name: 'Oops', creatorName: 'Sari' }).expect(201)
    ).body.data;

    await budi().delete(`/splittrax/trips/${trip.id}`).expect(404);
    await sari().delete(`/splittrax/trips/${trip.id}`).expect(200);
    await sari().get(`/splittrax/trips/${trip.id}`).expect(404);
    expect((await sari().get('/splittrax/trips').expect(200)).body.data).toEqual([]);
    expect((await sari().get('/splittrax/activity').expect(200)).body.data).toEqual([]);
  });

  it('validates the optional reason and unknown fields', async () => {
    const { trip } = await setup();
    const base = `/splittrax/trips/${trip.id}`;

    const tooLong = await sari().post(`${base}/cancel`).send({ reason: 'x'.repeat(201) }).expect(400);
    expect(tooLong.body.errorCode).toBe('VALIDATION_ERROR');
    const unknown = await sari().post(`${base}/cancel`).send({ isAdmin: true }).expect(400);
    expect(unknown.body.errorCode).toBe('VALIDATION_ERROR');
    await sari().post(`${base}/cancel`).expect(200);
  });

  it('rejects an equal split that only sums correctly', async () => {
    const { trip, sariMember, budiMember } = await setup();
    const res = await sari()
      .put(`/splittrax/trips/${trip.id}/expenses/${randomUUID()}`)
      .send({
        ...hotel(sariMember.id, [sariMember.id, budiMember.id], 100_000),
        splits: [
          { memberId: sariMember.id, amount: 70_000 },
          { memberId: budiMember.id, amount: 30_000 },
        ],
      })
      .expect(422);
    expect(res.body.errorCode).toBe('SPLIT_NOT_PROPORTIONAL');
  });

  it('shows the seeded canceled trip to its admin', async () => {
    const res = await t.http().get('/splittrax/trips').expect(200);
    const lombok = res.body.data.find(
      (l: { trip: { name: string } }) => l.trip.name === 'Lombok Getaway',
    );
    expect(lombok.trip.canceledAt).toEqual(expect.any(String));
    expect(lombok.members.filter((m: { leftAt: string | null }) => m.leftAt)).toHaveLength(1);
  });
});
