import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Presence } from '../src/chat/presence.ts';
import { startTempRedis } from '../src/dev/temp-redis.ts';
import { connectForWaiting } from '../src/redis.ts';

const server = await startTempRedis();
const redis = connectForWaiting(server.url, () => {});
after(async () => { redis.disconnect(); await server.stop(); });
let n = 0;
const create = (aliveMs = 60_000, graceMs = 100) => new Presence(redis, { prefix: `test-${process.pid}-${++n}`, aliveMs, graceMs });

test('two devices: online once, offline after the last one', async () => {
  const p = create();
  assert.deepEqual([await p.alive('asha', 'phone'), await p.alive('asha', 'laptop')], [true, false]);
  await p.disconnected('asha', 'phone');
  await sleep(130);
  assert.deepEqual([await p.sweep(), await p.whoIsOnline(['ravi', 'asha'])], [[], ['asha']]);
  await p.disconnected('asha', 'laptop');
  await sleep(130);
  const [a, b] = await Promise.all([p.sweep(), p.sweep()]); // two servers look at once
  assert.deepEqual([...a, ...b], ['asha']);
  assert.deepEqual(await p.whoIsOnline(['asha']), []);
});
test('reloading the page does not flicker', async () => {
  const p = create();
  await p.alive('asha', 'before');
  await p.disconnected('asha', 'before');
  assert.equal(await p.alive('asha', 'after'), false); // nobody is told
  await sleep(130);
  assert.deepEqual(await p.sweep(), []);
});
test('after a server crash its users go offline by themselves', async () => {
  const p = create(150);
  await p.alive('asha', 'on-crashed-server');
  await p.alive('ravi', 'on-living-server');
  await sleep(100);
  await p.alive('ravi', 'on-living-server');
  await sleep(100);
  assert.deepEqual(await p.sweep(), ['asha']);
  assert.deepEqual(await p.whoIsOnline(['asha', 'ravi']), ['ravi']);
});
