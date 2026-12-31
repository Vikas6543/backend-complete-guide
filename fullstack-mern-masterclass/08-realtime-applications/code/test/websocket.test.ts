import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { PriceFeed, type PriceFeedOptions } from '../src/ws/price-feed.ts';
import { until } from './helpers.ts';

async function setup(t: TestContext, options: Partial<PriceFeedOptions> = {}) {
  const server = createServer((_q, res) => res.end('http'));
  const feed = new PriceFeed(server, { allowedOrigins: ['https://shop.example'], ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { feed.close(); server.closeAllConnections(); server.close(); });
  const address = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  const connect = (origin = 'https://shop.example', path = '/prices', more = {}) => new WebSocket(`ws://${address}${path}`, { origin, ...more });
  const subscribe = async (products: string[], more = {}) => {
    const ws = connect(undefined, undefined, more);
    const received: string[] = [];
    ws.on('message', (d) => received.push(d.toString()));
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'subscribe', products }));
    await until(() => received.length === 1, 'subscribed');
    return { ws, received };
  };
  return { feed, connect, subscribe, address };
}
const refusedWith = async (ws: WebSocket) => { ws.on('error', () => {}); const [, res] = await once(ws, 'unexpected-response'); return (res as { statusCode: number }).statusCode; };

test('clients get only the prices they asked for; HTTP works on the same port', async (t) => {
  const { feed, subscribe, address } = await setup(t);
  const { received } = await subscribe(['kb']);
  feed.publish('ms', 1);
  feed.publish('kb', 2);
  await until(() => received.length === 2, 'price');
  assert.deepEqual(JSON.parse(received[1]!), { type: 'price', product: 'kb', pricePaise: 2 });
  assert.equal(await (await fetch(`http://${address}`)).text(), 'http');
});
test('other websites and other paths are refused', async (t) => {
  const { connect } = await setup(t);
  assert.equal(await refusedWith(connect('https://evil.example')), 403);
  assert.equal(await refusedWith(connect(undefined, '/other')), 404);
});
test('invalid and oversized messages end the connection', async (t) => {
  const { subscribe } = await setup(t);
  for (const [message, code] of [['not json', 1008], ['{"type":"x"}', 1008], ['x'.repeat(5_000), 1009]] as const) {
    const { ws } = await subscribe([]);
    ws.send(message);
    assert.equal((await once(ws, 'close'))[0], code);
  }
});
test('silent connections are removed, living ones stay', async (t) => {
  const { subscribe } = await setup(t, { heartbeatMs: 50 });
  const living = await subscribe(['kb']);
  const dead = await subscribe(['kb'], { autoPong: false }); // like a phone in a tunnel
  assert.equal((await once(dead.ws, 'close'))[0], 1006);
  assert.equal(living.ws.readyState, WebSocket.OPEN);
});
test('a slow client loses prices, not our memory', async (t) => {
  const { feed, subscribe } = await setup(t, { maxBufferedBytes: 10_000 });
  const { ws } = await subscribe(['kb']);
  ws.pause();
  const start = performance.now();
  while (feed.stats.skipped === 0) {
    for (let i = 0; i < 5_000; i++) feed.publish('kb', i);
    await sleep(1);
    assert.ok(performance.now() - start < 10_000);
  }
  ws.terminate();
});
