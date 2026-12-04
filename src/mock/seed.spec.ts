import { INVITE_CODE_ALPHABET, nextMemberColor, MEMBER_PALETTE } from './models.js';
import { SEED_IDS, SEED_INVITE_CODE, buildSeed } from './seed.js';

describe('buildSeed', () => {
  const seed = buildSeed(new Date('2026-12-04T00:00:00Z'));

  it('has unique ids within every collection', () => {
    for (const rows of [
      seed.trips,
      seed.members,
      seed.expenses,
      seed.settlements,
      seed.places,
      seed.invites,
      seed.activity,
    ]) {
      const ids = rows.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('keeps every expense internally consistent', () => {
    for (const e of seed.expenses) {
      const memberIds = new Set(
        seed.members.filter((m) => m.tripId === e.tripId).map((m) => m.id),
      );
      expect(e.splits.reduce((s, x) => s + x.amount, 0), e.title).toBe(
        e.totalAmount,
      );
      expect(memberIds.has(e.paidByMemberId), e.title).toBe(true);
      for (const s of e.splits) expect(memberIds.has(s.memberId)).toBe(true);
      for (const i of e.items) {
        for (const a of i.assigneeIds) expect(memberIds.has(a)).toBe(true);
      }
    }
  });

  it('prices by-item expenses from their items', () => {
    const cafe = seed.expenses.find((e) => e.id === SEED_IDS.expenseCafe)!;
    const itemsTotal = cafe.items.reduce((s, i) => s + i.qty * i.price, 0);
    expect(itemsTotal + cafe.taxAmount + cafe.serviceAmount).toBe(
      cafe.totalAmount,
    );
  });

  it('points the seeded invite at an unclaimed placeholder', () => {
    const invite = seed.invites.find((i) => i.code === SEED_INVITE_CODE)!;
    const member = seed.members.find((m) => m.id === invite.memberId)!;
    expect(member.userId).toBeNull();
    expect(new Date(invite.expiresAt).getTime()).toBeGreaterThan(
      new Date('2026-12-04T00:00:00Z').getTime(),
    );
  });

  it('uses only characters the Flutter invite alphabet allows', () => {
    for (const ch of SEED_INVITE_CODE) {
      expect(INVITE_CODE_ALPHABET).toContain(ch);
    }
  });

  it('references only existing trips, members and expenses', () => {
    const tripIds = new Set(seed.trips.map((t) => t.id));
    const memberIds = new Set(seed.members.map((m) => m.id));
    for (const m of seed.members) expect(tripIds.has(m.tripId)).toBe(true);
    for (const s of seed.settlements) {
      expect(memberIds.has(s.fromMemberId)).toBe(true);
      expect(memberIds.has(s.toMemberId)).toBe(true);
    }
    for (const a of seed.activity) {
      expect(tripIds.has(a.tripId)).toBe(true);
      expect(memberIds.has(a.actorMemberId)).toBe(true);
    }
  });

  it('returns a fresh copy on every call', () => {
    const a = buildSeed();
    const b = buildSeed();
    a.trips[0].name = 'changed';
    expect(b.trips[0].name).not.toBe('changed');
  });
});

describe('nextMemberColor', () => {
  it('returns the first palette color when none are used', () => {
    expect(nextMemberColor([])).toBe(MEMBER_PALETTE[0]);
  });

  it('skips used colors case-insensitively', () => {
    expect(nextMemberColor(['#ffd95a'])).toBe(MEMBER_PALETTE[1]);
  });

  it('cycles once every color is taken', () => {
    expect(nextMemberColor([...MEMBER_PALETTE])).toBe(MEMBER_PALETTE[0]);
  });
});
