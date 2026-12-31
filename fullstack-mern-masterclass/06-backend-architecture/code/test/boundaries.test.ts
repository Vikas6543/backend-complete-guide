import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { findViolations, readSources } from '../src/boundaries.ts';

test('the shop respects its architecture', () => {
  const files = readSources(path.join(import.meta.dirname, '../src/shop'));
  assert.ok(files.length > 10);
  assert.deepEqual(findViolations(files), []);
});
test('the check notices violations', () => {
  const one = (file: string, target: string) => findViolations([{ file, text: `import { x } from '${target}';` }]).length;
  assert.equal(one('payments/index.ts', '../orders/domain/order.ts'), 1);
  assert.equal(one('payments/index.ts', '../orders/index.ts'), 0);
  assert.equal(one('orders/domain/order.ts', '../infrastructure/db.ts'), 1);
  assert.equal(one('orders/domain/order.ts', '../../shared/domain-error.ts'), 0);
  assert.equal(one('orders/infrastructure/db.ts', '../domain/order.ts'), 0);
  assert.equal(one('shared/events.ts', '../orders/index.ts'), 1);
});
