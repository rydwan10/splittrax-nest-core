/**
 * The rounding rule for splitting whole rupiah, ported from the Flutter app's
 * `MoneyAllocator` / `ComputeSplits`.
 *
 * The client computes the shares, so the server does not need to reproduce its
 * tie order (member creation order is not synced). It enforces what every
 * correct client result has in common: the shares sum to the total (checked by
 * the expenses service) and each share is the exact proportional amount
 * rounded down or up by at most one rupiah ({@link shareBounds}).
 *
 * {@link allocateEqual} and {@link allocateProportional} are the reference
 * implementation of the client rule. The tests use them to prove that every
 * result of the rule passes {@link shareBounds}.
 *
 * All math is BigInt so large totals and weights never drift.
 */

/** Ids in tie order: the payer first, then `memberOrder`, then the rest by id. */
export function tieOrder(
  ids: Iterable<string>,
  payerId?: string | null,
  memberOrder: readonly string[] = [],
): string[] {
  const remaining = new Set(ids);
  const result: string[] = [];
  if (payerId != null && remaining.delete(payerId)) result.push(payerId);
  for (const id of memberOrder) {
    if (remaining.delete(id)) result.push(id);
  }
  result.push(...[...remaining].sort());
  return result;
}

/**
 * Equal split: `base = total / n`, and the first `total - base * n`
 * participants in tie order get one extra rupiah.
 */
export function allocateEqual(
  total: number,
  participantIds: Iterable<string>,
  payerId?: string | null,
  memberOrder: readonly string[] = [],
): Map<string, number> {
  if (total < 0) throw new RangeError('negative total');
  const ordered = tieOrder(participantIds, payerId, memberOrder);
  if (ordered.length === 0) throw new RangeError('no participants');
  const base = Math.floor(total / ordered.length);
  const remainder = total - base * ordered.length;
  return new Map(
    ordered.map((id, i) => [id, base + (i < remainder ? 1 : 0)] as const),
  );
}

/**
 * Largest-remainder split: each id gets `floor(total * w / sum(w))`, then the
 * leftover rupiah go one each to the largest fractional remainders, ties
 * broken by tie order.
 */
export function allocateProportional(
  total: number,
  weights: ReadonlyMap<string, bigint>,
  payerId?: string | null,
  memberOrder: readonly string[] = [],
): Map<string, number> {
  if (total < 0) throw new RangeError('negative total');
  let sum = 0n;
  for (const w of weights.values()) {
    if (w < 0n) throw new RangeError('negative weight');
    sum += w;
  }
  if (sum === 0n) throw new RangeError('weights sum to zero');

  const ordered = tieOrder(weights.keys(), payerId, memberOrder);
  const bigTotal = BigInt(total);
  const shares = new Map<string, number>();
  const remainders = new Map<string, bigint>();
  let allocated = 0;
  for (const id of ordered) {
    const product = bigTotal * weights.get(id)!;
    const share = Number(product / sum);
    shares.set(id, share);
    remainders.set(id, product % sum);
    allocated += share;
  }
  const leftover = total - allocated;
  if (leftover > 0) {
    const position = new Map(ordered.map((id, i) => [id, i] as const));
    const rank = [...ordered].sort((a, b) => {
      const ra = remainders.get(a)!;
      const rb = remainders.get(b)!;
      if (ra !== rb) return ra > rb ? -1 : 1;
      return position.get(a)! - position.get(b)!;
    });
    for (const id of rank.slice(0, leftover)) {
      shares.set(id, shares.get(id)! + 1);
    }
  }
  return shares;
}

export interface ShareBounds {
  /** `floor(total * w / sum(w))`. */
  min: number;
  /** `min`, plus one when the exact share has a fraction. */
  max: number;
}

/** The lowest and highest share each id may get under the rounding rule. */
export function shareBounds(
  total: number,
  weights: ReadonlyMap<string, bigint>,
): Map<string, ShareBounds> {
  let sum = 0n;
  for (const w of weights.values()) sum += w;
  if (sum === 0n) throw new RangeError('weights sum to zero');
  const bigTotal = BigInt(total);
  const bounds = new Map<string, ShareBounds>();
  for (const [id, w] of weights) {
    const product = bigTotal * w;
    const min = Number(product / sum);
    bounds.set(id, { min, max: min + (product % sum === 0n ? 0 : 1) });
  }
  return bounds;
}

/**
 * Per-member weights of a by-item split: each item's line total (qty * price)
 * is shared equally by its assignees, scaled by the LCM of the assignee counts
 * so every weight is an exact integer.
 */
export function itemWeights(
  items: ReadonlyArray<{
    qty: number;
    price: number;
    assigneeIds?: readonly string[];
  }>,
): Map<string, bigint> {
  const assigneeSets = items.map((i) => new Set(i.assigneeIds ?? []));
  let lcm = 1n;
  for (const set of assigneeSets) {
    if (set.size > 0) lcm = lcmOf(lcm, BigInt(set.size));
  }
  const weights = new Map<string, bigint>();
  items.forEach((item, index) => {
    const assignees = assigneeSets[index];
    if (assignees.size === 0) return;
    const perHead =
      BigInt(item.qty) * BigInt(item.price) * (lcm / BigInt(assignees.size));
    for (const id of assignees) {
      weights.set(id, (weights.get(id) ?? 0n) + perHead);
    }
  });
  return weights;
}

function gcd(a: bigint, b: bigint): bigint {
  return b === 0n ? a : gcd(b, a % b);
}

function lcmOf(a: bigint, b: bigint): bigint {
  return (a / gcd(a, b)) * b;
}
