import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SessionStore } from '../src/sessions/session-store.ts';
import { setupRedis } from './helpers.ts';

const t = await setupRedis();
const redis = await t.connect();

test('create, read, log out one device, log out everywhere', async () => {
  const prefix = t.prefix();
  const sessions = new SessionStore(redis, { prefix, idleMs: 60_000, maxMs: 600_000 });
  const [phone, laptop, tablet] = [await sessions.create('u1', 'phone'), await sessions.create('u1', 'laptop'), await sessions.create('u1', 'tablet')];
  const other = await sessions.create('u2', 'phone');
  assert.equal((await sessions.get(phone))?.device, 'phone');
  assert.equal(await sessions.get('guess'), null);
  await sessions.destroy(phone);
  assert.deepEqual([await sessions.get(phone), (await sessions.get(laptop))?.userId], [null, 'u1']);
  await sessions.destroyAll('u1');
  assert.deepEqual([await sessions.get(laptop), await sessions.get(tablet)], [null, null]);
  assert.equal((await sessions.get(other))?.userId, 'u2');
  assert.equal((await sessions.get(await sessions.create('u1', 'new')))?.device, 'new');
  assert.equal(await sessions.get(laptop), null); // a new login does not revive old ones
});
test('the cookie value is not stored in Redis', async () => {
  const prefix = t.prefix();
  const id = await new SessionStore(redis, { prefix, idleMs: 60_000, maxMs: 600_000 }).create('u1', 'phone');
  const keys = await redis.keys(`${prefix}*`); // fine in a test, never in production
  assert.equal(keys.length, 2);
  for (const key of keys) assert.ok(!key.includes(id) && !(await redis.get(key))!.includes(id));
});
test('use extends the session, but not beyond the maximum', async () => {
  const sessions = new SessionStore(redis, { prefix: t.prefix(), idleMs: 400, maxMs: 1_000 });
  const [used, unused] = [await sessions.create('u1', 'used'), await sessions.create('u1', 'unused')];
  for (let i = 0; i < 3; i++) { await sleep(200); assert.ok(await sessions.get(used), `after ${(i + 1) * 200} ms`); }
  assert.equal(await sessions.get(unused), null);
  await sleep(200); await sessions.get(used); await sleep(300);
  assert.equal(await sessions.get(used), null);
});
