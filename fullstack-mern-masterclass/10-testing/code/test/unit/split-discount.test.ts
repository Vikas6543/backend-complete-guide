import { describe, expect, it } from 'vitest';
import { splitDiscount } from '../../src/pricing/price.ts';

describe('splitDiscount', () => {
  it('gives the odd paisa to the line that lost most by rounding', () => {
    expect(splitDiscount([100, 100, 100], 100)).toEqual([34, 33, 33]);
    expect(splitDiscount([1, 2], 1)).toEqual([0, 1]);
  });
  // Written after the mutation test: "lost" was never checked with amounts above one paisa.
  it('looks at the lost fraction, not at the size of the share', () => {
    // exact shares: 3.08 and 0.92. The second one lost more.
    expect(splitDiscount([10, 3], 4)).toEqual([3, 1]);
  });
  it('handles a cart that costs nothing', () => {
    expect(splitDiscount([0, 0], 0)).toEqual([0, 0]);
  });

  // A property: something that is true for EVERY input. We try 2,000 random carts.
  it('never creates or loses a paisa, and never makes a line negative', () => {
    let seed = 42; // fixed, so that a failure can be repeated
    const random = (max: number) => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return seed % (max + 1);
    };
    for (let round = 0; round < 2_000; round++) {
      const lines = Array.from({ length: 1 + random(8) }, () => random(100_000));
      const total = lines.reduce((a, b) => a + b, 0);
      const discount = random(total);
      const shares = splitDiscount(lines, discount);
      const message = `lines ${JSON.stringify(lines)}, discount ${discount}`;
      expect(shares.reduce((a, b) => a + b, 0), message).toBe(discount);
      expect(shares.every((share, i) => Number.isInteger(share) && share >= 0 && share <= lines[i]!), message).toBe(true);
    }
  });
});
