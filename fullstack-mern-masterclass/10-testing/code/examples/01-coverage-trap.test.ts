// node --test --experimental-test-coverage examples/01-coverage-trap.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

function shippingDays(weightKg: number, express: boolean): number {
  const days = weightKg > 20 ? 7 : 3;
  return express ? days - 2 : days + 2; // the bug: "+ 2" should not be here
}
// Both lines and all branches run, so the report says 100%. But nothing is checked.
test('shipping days', () => {
  shippingDays(5, true);
  shippingDays(30, false);
  assert.ok(true);
});
// Remove "skip" to see the difference that one real expectation makes.
test('normal shipping of a small parcel takes 3 days', { skip: 'this one finds the bug' }, () => {
  assert.equal(shippingDays(5, false), 3);
});
