import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startWorld } from '../src/dev/world.ts';
import { NotificationFeed } from '../src/sse/notification-feed.ts';
import { until } from './helpers.ts';

let world: Awaited<ReturnType<typeof startWorld>>;
let one: Awaited<ReturnType<typeof world.startServer>>, two: typeof one;
before(async () => { world = await startWorld(() => {}); [one, two] = await Promise.all([world.startServer(), world.startServer()]); });
after(() => world.stop());

async function listen(url: string, user: string, lastId?: string, lifetimeMs?: number) {
  const abort = new AbortController();
  const res = await fetch(`${url}/notifications/stream`, { signal: abort.signal, headers: { authorization: `Bearer ${await world.tokens.sign(user, lifetimeMs)}`, ...(lastId && { 'last-event-id': lastId }) } });
  const state = { text: '', ended: false };
  void (async () => { try { for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) state.text += chunk; } catch { /* aborted */ } state.ended = true; })();
  const titles = () => [...state.text.matchAll(/data: (\{"title.*)/g)].map((m) => (JSON.parse(m[1]!) as { title: string }).title);
  const ids = () => [...state.text.matchAll(/^id: (.*)$/gm)].map((m) => m[1]!);
  await until(() => state.text.includes('retry'), 'stream open');
  return { res, state, titles, ids, close: () => abort.abort() };
}
const push = (user: string, title: string) => one.feed.push(user, { title, link: '/' });

test('live events reach the right user on another server', async () => {
  const asha = await listen(two.url, 'asha');
  assert.match(asha.res.headers.get('content-type')!, /text\/event-stream/);
  await new Promise((r) => setTimeout(r, 100));
  await push('ravi', 'not for asha');
  await push('asha', 'line\nbreak');
  await until(() => asha.titles().length === 1, 'event');
  assert.deepEqual(asha.titles(), ['line\nbreak']);
  asha.close();
});
test('a returning client gets exactly what it missed, in order', async () => {
  const first = await listen(two.url, 'meena', '0-0');
  await push('meena', 'n1');
  await until(() => first.titles().length === 1, 'first event');
  first.close();
  await push('meena', 'n2');
  await push('meena', 'n3');
  const second = await listen(one.url, 'meena', first.ids()[0]);
  await push('meena', 'n4');
  await until(() => second.titles().length === 3, 'missed events');
  assert.deepEqual(second.titles(), ['n2', 'n3', 'n4']);
  second.close();
});
test('nothing is lost or doubled while events arrive during opening', async () => {
  const sending = (async () => { for (let i = 0; i < 80; i++) await push('kiran', `k${i}`); })();
  const client = await listen(two.url, 'kiran', '0-0');
  await sending;
  await until(() => client.titles().length >= 80, 'all events');
  assert.deepEqual(client.titles(), Array.from({ length: 80 }, (_, i) => `k${i}`));
  client.close();
});
test('after too long away the client is told to reload', async () => {
  const client = await listen(one.url, 'asha', '1-1');
  await until(() => client.state.text.includes('event: reset'), 'reset');
  client.close();
});
test('no token, no stream; an expired token ends it', async () => {
  assert.equal((await fetch(`${one.url}/notifications/stream`)).status, 401);
  const client = await listen(one.url, 'asha', undefined, 1_000);
  await until(() => client.state.ended, 'end', 4_000);
});
test('an event that arrives just after the history was read is not lost', async (t) => {
  const subscriber = one.redis.duplicate();
  t.after(() => subscriber.disconnect());
  await subscriber.ping(); // becoming ready makes the feed read again, which would hide the bug
  let pushed = false;
  // The worst moment, on purpose: Redis has answered, but we have not looked at the answer yet.
  const redis = new Proxy(one.redis, { get(target, name) {
    const value: unknown = Reflect.get(target, name, target);
    if (typeof value !== 'function') return value;
    return async (...args: unknown[]) => {
      const answer: unknown = await value.apply(target, args);
      if (name === 'xrange' && !pushed) { pushed = true; await push('lina', 'at the worst moment'); }
      return answer;
    };
  } });
  const got: string[] = [];
  const end = await new NotificationFeed(redis, subscriber).open('lina', '0-0', (e) => got.push(e.type), (e) => { throw e; });
  await until(() => got.length === 1, 'the event', 1_500);
  end();
});
