// node --test examples/03-flaky.test.ts
// Three causes of flaky tests, each with its cure.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// 1. TIME. The bad version fails once a year, on New Year's Eve, or in another time zone.
const greeting = (now: Date) => (now.getUTCHours() < 12 ? 'Good morning' : 'Good afternoon');
test('time: pass it in', () => {
  assert.equal(greeting(new Date('2026-01-05T11:59:59Z')), 'Good morning');
  assert.equal(greeting(new Date('2026-01-05T12:00:00Z')), 'Good afternoon');
});

// 2. SHARED STATE. With one global cart, the result depends on which test runs first.
const newCart = () => ({ items: [] as string[], add(item: string) { this.items.push(item); return this.items.length; } });
test('state: each test creates its own', () => { assert.equal(newCart().add('keyboard'), 1); });
test('state: so the order does not matter', () => { assert.equal(newCart().add('mouse'), 1); });

// 3. WAITING. sleep(100) is too short on a busy computer, and too long on a fast one.
async function until(done: () => boolean, ms = 2_000): Promise<void> {
  const end = Date.now() + ms;
  while (!done()) { assert.ok(Date.now() < end, 'took too long'); await new Promise((r) => setTimeout(r, 5)); }
}
test('waiting: for the event, not for a time', async () => {
  let saved = false;
  setTimeout(() => { saved = true; }, Math.random() * 50);
  await until(() => saved);
  assert.equal(saved, true);
});
