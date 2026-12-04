import { randomUUID } from 'node:crypto';
import { type TestApp, createTestApp } from './support/app.js';

/**
 * The product story end to end, with two real "phones": Sari creates a trip
 * and pays for dinner, her friend Budi joins through an invite, they log more
 * costs, then settle up. Starts from an empty account (no seed trips).
 */
describe('Trip journey (e2e)', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(async () => {
    await t.close();
  });

  it('plays out the whole flow', async () => {
    const sari = t.http('user-sari');
    const budi = t.http('user-budi');

    // 1. Sari creates "Trip to Bali" and starts with an empty feed of one.
    const trip = (
      await sari
        .post('/splittrax/trips')
        .send({ name: 'Trip to Bali', destination: 'Bali', creatorName: 'Sari' })
        .expect(201)
    ).body.data;
    expect((await sari.get('/splittrax/trips').expect(200)).body.data).toHaveLength(1);
    expect((await budi.get('/splittrax/trips').expect(200)).body.data).toEqual([]);

    // 2. She adds Budi by name, then invites him.
    const budiMember = (
      await sari.post(`/splittrax/trips/${trip.id}/members`).send({ displayName: 'Budi' }).expect(201)
    ).body.data;
    const invite = (
      await sari
        .post(`/splittrax/trips/${trip.id}/invites`)
        .send({ memberId: budiMember.id })
        .expect(201)
    ).body.data;

    // 3. Budi opens the link, sees who he'd be, and claims the spot.
    const preview = (await budi.get(`/splittrax/invites/${invite.code}`).expect(200)).body.data;
    expect(preview).toMatchObject({
      trip: { name: 'Trip to Bali' },
      member: { displayName: 'Budi' },
      memberCount: 2,
    });
    expect(
      (await budi.post(`/splittrax/invites/${invite.code}/claim`).send({}).expect(200)).body.data,
    ).toEqual({ tripId: trip.id });

    // The same ledger looks different from each phone.
    const sariLedger = (await sari.get(`/splittrax/trips/${trip.id}`).expect(200)).body.data;
    const budiLedger = (await budi.get(`/splittrax/trips/${trip.id}`).expect(200)).body.data;
    const meOf = (ledger: typeof sariLedger) =>
      ledger.members.find((m: { isMe: boolean }) => m.isMe).displayName;
    expect(meOf(sariLedger)).toBe('Sari');
    expect(meOf(budiLedger)).toBe('Budi');
    const sariId = sariLedger.members.find((m: { isMe: boolean }) => m.isMe).id;

    // 4. Sari pays Rp 300.000 for dinner first, split equally.
    const dinnerId = randomUUID();
    await sari
      .put(`/splittrax/trips/${trip.id}/expenses/${dinnerId}`)
      .send({
        title: 'Dinner',
        totalAmount: 300_000,
        paidByMemberId: sariId,
        date: new Date().toISOString(),
        splitMode: 'equal',
        splits: [
          { memberId: sariId, amount: 150_000 },
          { memberId: budiMember.id, amount: 150_000 },
        ],
      })
      .expect(200);

    // 5. Budi logs a scanned receipt, split by item, with tax.
    const cafeId = randomUUID();
    const latte = randomUUID();
    const cake = randomUUID();
    await budi
      .put(`/splittrax/trips/${trip.id}/expenses/${cafeId}`)
      .send({
        title: 'Cafe',
        totalAmount: 110_000,
        paidByMemberId: budiMember.id,
        date: new Date().toISOString(),
        splitMode: 'by_item',
        taxAmount: 10_000,
        items: [
          { id: latte, name: 'Latte', qty: 1, price: 40_000, assigneeIds: [sariId] },
          { id: cake, name: 'Cake', qty: 1, price: 60_000, assigneeIds: [budiMember.id] },
        ],
        splits: [
          { memberId: sariId, amount: 44_000 },
          { memberId: budiMember.id, amount: 66_000 },
        ],
      })
      .expect(200);

    // 6. Both see both expenses, newest first.
    const afterExpenses = (await sari.get(`/splittrax/trips/${trip.id}`).expect(200)).body.data;
    expect(afterExpenses.expenses.map((e: { title: string }) => e.title).sort()).toEqual([
      'Cafe',
      'Dinner',
    ]);

    // Net: Sari paid 300k, owes 150k+44k = 194k -> +106k. Budi is -106k.
    const net = new Map<string, number>();
    for (const m of afterExpenses.members) net.set(m.id, 0);
    for (const e of afterExpenses.expenses) {
      net.set(e.paidByMemberId, net.get(e.paidByMemberId)! + e.totalAmount);
      for (const s of e.splits) net.set(s.memberId, net.get(s.memberId)! - s.amount);
    }
    expect(net.get(sariId)).toBe(106_000);
    expect(net.get(budiMember.id)).toBe(-106_000);

    // 7. Budi pays Sari back; the client retries the POST with the same id.
    const settlementId = randomUUID();
    const pay = {
      id: settlementId,
      fromMemberId: budiMember.id,
      toMemberId: sariId,
      amount: 106_000,
    };
    await budi.post(`/splittrax/trips/${trip.id}/settlements`).send(pay).expect(201);
    await budi.post(`/splittrax/trips/${trip.id}/settlements`).send(pay).expect(201);
    const settled = (await sari.get(`/splittrax/trips/${trip.id}`).expect(200)).body.data;
    expect(settled.settlements).toHaveLength(1);

    // 8. They save a place together.
    await sari
      .post(`/splittrax/trips/${trip.id}/places`)
      .send({ placeRef: 'fake:uluwatu', name: 'Uluwatu Temple', category: 'attractions' })
      .expect(201);
    const picks = (await budi.get(`/splittrax/trips/${trip.id}/places`).expect(200)).body.data;
    expect(picks).toMatchObject([{ name: 'Uluwatu Temple', savedByMemberId: sariId }]);

    // 9. The feed tells the story, newest first, from either phone.
    const feed = (await budi.get('/splittrax/activity').expect(200)).body.data;
    expect(feed.map((a: { type: string }) => a.type)).toEqual([
      'place_saved',
      'settlement_added',
      'expense_added',
      'expense_added',
      'member_joined',
      'member_added',
      'trip_created',
    ]);
    expect(feed[0]).toMatchObject({ actorName: 'Sari', actorIsMe: false });
    expect(feed[1]).toMatchObject({ actorName: 'Budi', actorIsMe: true, amount: 106_000, title: 'Sari' });

    // 10. An outsider sees none of it.
    const outsider = t.http('user-eve');
    await outsider.get(`/splittrax/trips/${trip.id}`).expect(404);
    await outsider
      .post(`/splittrax/trips/${trip.id}/settlements`)
      .send({ fromMemberId: budiMember.id, toMemberId: sariId, amount: 1 })
      .expect(404);
    expect((await outsider.get('/splittrax/activity').expect(200)).body.data).toEqual([]);

    // 11. Deleting an expense updates the ledger and the feed.
    await sari.delete(`/splittrax/trips/${trip.id}/expenses/${dinnerId}`).expect(200);
    const afterDelete = (await sari.get(`/splittrax/trips/${trip.id}`).expect(200)).body.data;
    expect(afterDelete.expenses).toHaveLength(1);
    const feed2 = (await sari.get('/splittrax/activity?limit=100').expect(200)).body.data;
    expect(feed2[0]).toMatchObject({ type: 'expense_deleted', refExists: false });
    expect(
      feed2.find((a: { type: string; refId: string }) => a.type === 'expense_added' && a.refId === dinnerId)
        .refExists,
    ).toBe(false);
  });
});
