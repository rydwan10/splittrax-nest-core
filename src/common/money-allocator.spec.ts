import {
  allocateEqual,
  allocateProportional,
  itemWeights,
  shareBounds,
  tieOrder,
} from './money-allocator.js';

/** Small deterministic PRNG so the property tests are repeatable. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sum = (m: ReadonlyMap<string, number>) =>
  [...m.values()].reduce((a, b) => a + b, 0);

describe('tieOrder', () => {
  it('puts the payer first, then member order, then the rest by id', () => {
    expect(tieOrder(['d', 'c', 'b', 'a'], 'c', ['a', 'b'])).toEqual(['c', 'a', 'b', 'd']);
  });

  it('ignores a payer who is not taking part and counts duplicates once', () => {
    expect(tieOrder(['b', 'a', 'a'], 'zz', [])).toEqual(['a', 'b']);
  });
});

describe('allocateEqual', () => {
  it('gives the leftover rupiah to the payer first', () => {
    const shares = allocateEqual(100, ['a', 'b', 'c'], 'b', ['a', 'b', 'c']);
    expect([...shares]).toEqual([
      ['b', 34],
      ['a', 33],
      ['c', 33],
    ]);
  });

  it('follows member order after the payer, then spills over', () => {
    const shares = allocateEqual(101, ['a', 'b', 'c'], 'c', ['a', 'b', 'c']);
    expect(Object.fromEntries(shares)).toEqual({ c: 34, a: 34, b: 33 });
  });

  it('can leave later participants with zero when the total is tiny', () => {
    const shares = allocateEqual(2, ['a', 'b', 'c'], null, ['a', 'b', 'c']);
    expect(Object.fromEntries(shares)).toEqual({ a: 1, b: 1, c: 0 });
  });

  it('rejects a negative total and no participants', () => {
    expect(() => allocateEqual(-1, ['a'])).toThrow(RangeError);
    expect(() => allocateEqual(10, [])).toThrow(RangeError);
  });
});

describe('allocateProportional', () => {
  it('splits exactly when the weights divide the total', () => {
    const shares = allocateProportional(
      300,
      new Map([
        ['a', 1n],
        ['b', 2n],
      ]),
    );
    expect(Object.fromEntries(shares)).toEqual({ a: 100, b: 200 });
  });

  it('gives leftover rupiah to the largest remainders, ties by tie order', () => {
    // 10 split 1:1:1 = 3.33 each; one leftover goes to the first in order.
    const shares = allocateProportional(
      10,
      new Map([
        ['a', 1n],
        ['b', 1n],
        ['c', 1n],
      ]),
      'c',
      ['a', 'b', 'c'],
    );
    expect(Object.fromEntries(shares)).toEqual({ c: 4, a: 3, b: 3 });

    // 10 split 5:3:2 has no remainder issue; 7 split 1:2 -> 2.33 / 4.67.
    const uneven = allocateProportional(
      7,
      new Map([
        ['a', 1n],
        ['b', 2n],
      ]),
    );
    expect(Object.fromEntries(uneven)).toEqual({ a: 2, b: 5 });
  });

  it('gives zero weights zero and rejects bad input', () => {
    const shares = allocateProportional(
      9,
      new Map([
        ['a', 0n],
        ['b', 3n],
      ]),
    );
    expect(Object.fromEntries(shares)).toEqual({ a: 0, b: 9 });
    expect(() => allocateProportional(1, new Map([['a', 0n]]))).toThrow(RangeError);
    expect(() => allocateProportional(1, new Map([['a', -1n]]))).toThrow(RangeError);
  });

  it('stays exact beyond 2^53', () => {
    const total = 1_000_000_000_000;
    const weights = new Map([
      ['a', 10_000_000_000_000_001n],
      ['b', 10_000_000_000_000_001n],
      ['c', 10_000_000_000_000_001n],
    ]);
    expect(sum(allocateProportional(total, weights))).toBe(total);
  });
});

describe('shareBounds', () => {
  it('is floor and ceil of the exact share', () => {
    const b = shareBounds(
      10,
      new Map([
        ['a', 1n],
        ['b', 2n],
      ]),
    );
    expect(b.get('a')).toEqual({ min: 3, max: 4 });
    expect(b.get('b')).toEqual({ min: 6, max: 7 });
  });

  it('is a single value when the share is exact', () => {
    const b = shareBounds(
      90,
      new Map([
        ['a', 1n],
        ['b', 2n],
      ]),
    );
    expect(b.get('a')).toEqual({ min: 30, max: 30 });
    expect(b.get('b')).toEqual({ min: 60, max: 60 });
  });
});

describe('itemWeights', () => {
  it('shares each line equally among its assignees with exact integers', () => {
    const w = itemWeights([
      { qty: 1, price: 100_000, assigneeIds: ['a'] },
      { qty: 2, price: 25_000, assigneeIds: ['b', 'c'] },
      { qty: 1, price: 30_000, assigneeIds: ['a', 'b', 'c'] },
    ]);
    // lcm of 1, 2, 3 = 6: a = 100000*6 + 30000*2, b = c = 25000*3*... check ratios.
    const total = [...w.values()].reduce((x, y) => x + y, 0n);
    // Line totals 100000 + 50000 + 30000 = 180000, scaled by the lcm.
    expect(total).toBe(180_000n * 6n);
    expect(w.get('a')).toBe(100_000n * 6n + 10_000n * 6n);
    expect(w.get('b')).toBe(25_000n * 6n + 10_000n * 6n);
    expect(w.get('c')).toBe(25_000n * 6n + 10_000n * 6n);
  });

  it('counts a duplicate assignee once and skips unassigned items', () => {
    const w = itemWeights([
      { qty: 1, price: 10, assigneeIds: ['a', 'a'] },
      { qty: 1, price: 99, assigneeIds: [] },
    ]);
    expect([...w]).toEqual([['a', 10n]]);
  });
});

describe('the client rule always satisfies the server bounds', () => {
  it('equal splits: sums to the total and stays within floor/ceil', () => {
    const rand = mulberry32(42);
    for (let i = 0; i < 500; i++) {
      const n = 1 + Math.floor(rand() * 9);
      const total = Math.floor(rand() * 5_000_000);
      const ids = Array.from({ length: n }, (_, k) => `m${k}`);
      const payer = rand() < 0.7 ? ids[Math.floor(rand() * n)] : null;
      const shares = allocateEqual(total, ids, payer, ids);

      expect(sum(shares)).toBe(total);
      const bounds = shareBounds(total, new Map(ids.map((id) => [id, 1n] as const)));
      for (const [id, share] of shares) {
        const b = bounds.get(id)!;
        expect(share).toBeGreaterThanOrEqual(b.min);
        expect(share).toBeLessThanOrEqual(b.max);
      }
    }
  });

  it('proportional splits: sums to the total and stays within floor/ceil', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 500; i++) {
      const n = 1 + Math.floor(rand() * 7);
      const ids = Array.from({ length: n }, (_, k) => `m${k}`);
      const weights = new Map(
        ids.map((id) => [id, BigInt(1 + Math.floor(rand() * 500_000))] as const),
      );
      const total = Math.floor(rand() * 9_000_000);
      const shares = allocateProportional(total, weights, ids[0], ids);

      expect(sum(shares)).toBe(total);
      const bounds = shareBounds(total, weights);
      for (const [id, share] of shares) {
        expect(share).toBeGreaterThanOrEqual(bounds.get(id)!.min);
        expect(share).toBeLessThanOrEqual(bounds.get(id)!.max);
      }
    }
  });

  it('is deterministic and never negative', () => {
    const ids = ['x', 'y', 'z'];
    const a = allocateEqual(1_000_001, ids, 'y', ids);
    const b = allocateEqual(1_000_001, ids, 'y', ids);
    expect([...a]).toEqual([...b]);
    expect([...a.values()].every((v) => v >= 0)).toBe(true);
  });
});
