import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, Message, ServerToClient } from '../src/chat/events.ts';
import { startWorld } from '../src/dev/world.ts';
import { until } from './helpers.ts';

type Client = Socket<ServerToClient, ClientToServer>;
let world: Awaited<ReturnType<typeof startWorld>>;
let one: Awaited<ReturnType<typeof world.startServer>>, two: typeof one;
const errors: unknown[] = [];
const sockets: Client[] = [];
before(async () => {
  world = await startWorld((e) => errors.push(e));
  const presence = { prefix: 'p', graceMs: 200, sweepMs: 50 };
  [one, two] = await Promise.all([world.startServer({ presence }), world.startServer({ presence })]);
});
after(async () => { sockets.forEach((s) => s.disconnect()); await world.stop(); assert.deepEqual(errors, []); });

const raw = (url: string, options: Parameters<typeof io>[1]) => { const s: Client = io(url, { transports: ['websocket'], forceNew: true, reconnection: false, ...options }); sockets.push(s); return s; };
async function connect(url: string, user: string, lifetimeMs?: number) {
  const socket = raw(url, { auth: { token: await world.tokens.sign(user, lifetimeMs) } });
  const got: Message[] = [];
  socket.on('message', (m) => got.push(m));
  await until(() => socket.connected, `${user} connected`);
  await socket.emitWithAck('message:sync', { conversationId: 'any', after: 0 }); // answers when all rooms are joined
  return { socket, got };
}
const newConversation = async (...members: string[]) => { const id = randomUUID(); await world.store.create(id, members); return id; };
const send = (s: Client, conversationId: string, text: string, clientId = randomUUID()) => s.timeout(5_000).emitWithAck('message:send', { conversationId, clientId, text });

test('a message reaches members on both servers, and nobody else', async () => {
  const c = await newConversation('asha', 'ravi');
  const [asha, ashaLaptop, ravi, stranger] = await Promise.all([connect(one.url, 'asha'), connect(two.url, 'asha'), connect(two.url, 'ravi'), connect(two.url, 'eve')]);
  const answer = await send(asha.socket, c, ' hello ');
  assert.ok(answer.ok && answer.data.seq === 1 && answer.data.senderId === 'asha' && answer.data.text === 'hello');
  await until(() => ravi.got.length === 1 && ashaLaptop.got.length === 1, 'delivery');
  await sleep(50);
  assert.equal(stranger.got.length, 0);
  for (const attempt of [send(stranger.socket, c, 'let me in'), stranger.socket.emitWithAck('message:sync', { conversationId: c, after: 0 }), stranger.socket.emitWithAck('presence:get', { conversationId: c })]) assert.deepEqual(await attempt, { ok: false, error: 'NOT_FOUND' });
});
test('nothing is missed between the first sync and joining the rooms', async () => {
  const c = await newConversation('asha', 'ravi');
  // A server on which finding the rooms takes long.
  const store = new Proxy(world.store, { get(target, name) {
    if (name === 'listFor') return async (user: string) => { await sleep(150); return target.listFor(user); };
    const value: unknown = Reflect.get(target, name, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  const slow = await world.startServer({ store, presence: { prefix: 'slow' } });
  const asha = await connect(one.url, 'asha');
  const socket = raw(slow.url, { auth: { token: await world.tokens.sign('ravi') } });
  const got: string[] = [];
  socket.on('message', (m) => got.push(m.text));
  await until(() => socket.connected, 'connected');
  const history = await socket.emitWithAck('message:sync', { conversationId: c, after: 0 });
  if (history.ok) got.push(...history.data.messages.map((m) => m.text));
  await send(asha.socket, c, 'just after');
  await until(() => got.length === 1, 'the message', 1_500);
});
test('sending again with the same clientId stores and delivers once', async () => {
  const c = await newConversation('asha', 'ravi');
  const [asha, ravi] = await Promise.all([connect(one.url, 'asha'), connect(two.url, 'ravi')]);
  const id = randomUUID();
  const answers = await Promise.all([send(asha.socket, c, 'once', id), send(asha.socket, c, 'once', id), send(asha.socket, c, 'once', id)]);
  assert.deepEqual(answers.map((a) => a.ok && a.data.seq), [1, 1, 1]);
  assert.deepEqual((await send(asha.socket, c, 'next')).ok, true);
  await until(() => ravi.got.length === 2, 'delivery');
  assert.deepEqual(ravi.got.map((m) => m.seq).sort(), [1, 2]); // no number was wasted
});
test('parallel senders get numbers without gaps, visible in order', async () => {
  const c = await newConversation('asha', 'ravi');
  let watching = true;
  const seen: number[] = [];
  const watcher = (async () => { while (watching) for (const m of (await world.store.messagesAfter(c, 'asha', seen.at(-1) ?? 0)).messages) seen.push(m.seq); })();
  await Promise.all(Array.from({ length: 30 }, (_, i) => world.store.addMessage({ conversationId: c, senderId: i % 2 ? 'asha' : 'ravi', clientId: randomUUID(), text: String(i) })));
  await until(() => seen.length === 30, 'all seen');
  watching = false;
  await watcher;
  assert.deepEqual(seen, Array.from({ length: 30 }, (_, i) => i + 1));
});
test('no token, a wrong token and a foreign website are refused', async () => {
  const failure = async (options: Parameters<typeof io>[1]) => { const s = raw(one.url, options); return new Promise<string>((r) => s.on('connect_error', (e) => r(e.message))); };
  assert.equal(await failure({}), 'UNAUTHENTICATED');
  assert.equal(await failure({ auth: { token: 'x.y.z' } }), 'UNAUTHENTICATED');
  assert.match(await failure({ auth: { token: await world.tokens.sign('asha') }, extraHeaders: { origin: 'https://evil.example' } }), /websocket error/);
});
test('invalid input gets an answer and never stops the server', async () => {
  const c = await newConversation('asha');
  const { socket } = await connect(one.url, 'asha');
  const anything = socket as unknown as Socket;
  for (const bad of [null, 'text', { conversationId: c }, { conversationId: { $ne: null }, clientId: randomUUID(), text: 'x' }, { conversationId: c, clientId: randomUUID(), text: '   ' }]) assert.deepEqual(await anything.emitWithAck('message:send', bad), { ok: false, error: 'INVALID' });
  anything.emit('message:send', 'no ack'); anything.emit('message:send', {}, 'not a function'); anything.emit('typing', null);
  await sleep(50);
  assert.equal(socket.connected, true);
});
test('flooding is refused', async () => {
  const c = await newConversation('asha');
  const { socket } = await connect(one.url, 'asha');
  const answers = await Promise.all(Array.from({ length: 20 }, () => send(socket, c, 'spam')));
  const refused = answers.filter((a) => !a.ok && a.error === 'RATE_LIMITED').length;
  assert.ok(refused >= 8 && refused <= 10, String(refused));
});
test('a removed member stops receiving at once, on every server; an added one starts', async () => {
  const c = await newConversation('asha', 'ravi');
  const [asha, ravi, meena] = await Promise.all([connect(one.url, 'asha'), connect(two.url, 'ravi'), connect(two.url, 'meena')]);
  const removed: string[] = [];
  ravi.socket.on('conversation:removed', (e) => removed.push(e.conversationId));
  await one.chat.removeMember(c, 'ravi');
  await one.chat.addMember(c, 'meena');
  await until(() => removed.length === 1, 'removed');
  await send(asha.socket, c, 'secret');
  await until(() => meena.got.length === 1, 'delivery to the new member');
  assert.equal(ravi.got.length, 0);
  assert.deepEqual(await send(ravi.socket, c, 'still here?'), { ok: false, error: 'NOT_FOUND' });
});
test('connections end with the token, and on demand on all servers', async () => {
  const short = await connect(one.url, 'zoe', 1_000);
  await until(() => !short.socket.connected, 'expired', 4_000);
  const devices = await Promise.all([connect(one.url, 'zoe'), connect(two.url, 'zoe')]);
  one.chat.disconnectUser('zoe');
  await until(() => devices.every((d) => !d.socket.connected), 'all devices disconnected');
});
test('presence, typing and read receipts reach the other members only', async () => {
  const c = await newConversation('lena', 'omar');
  const lena = await connect(one.url, 'lena');
  const events: string[] = [];
  lena.socket.on('presence', (e) => events.push(`${e.userId} ${e.online}`));
  lena.socket.on('typing', (e) => events.push(`${e.userId} typing`));
  lena.socket.on('read', (e) => events.push(`${e.userId} read ${e.seq}`));
  const omar = await connect(two.url, 'omar');
  await until(() => events.length === 1, 'online');
  const own: string[] = [];
  omar.socket.on('typing', () => own.push('typing'));
  omar.socket.emit('typing', { conversationId: c, active: true });
  await until(() => events.length === 2, 'typing');
  await send(lena.socket, c, 'hi');
  assert.deepEqual(await omar.socket.emitWithAck('message:read', { conversationId: c, seq: 1 }), { ok: true, data: null });
  assert.deepEqual(await omar.socket.emitWithAck('message:read', { conversationId: c, seq: 9 }), { ok: false, error: 'NOT_FOUND' });
  assert.deepEqual(await lena.socket.emitWithAck('presence:get', { conversationId: c }), { ok: true, data: { online: ['lena', 'omar'] } });
  assert.deepEqual((await world.store.listFor('omar'))[0], { id: c, lastSeq: 1, unread: 0 });
  omar.socket.disconnect();
  await until(() => events.length === 4, 'offline');
  assert.deepEqual(events, ['omar true', 'omar typing', 'omar read 1', 'omar false']);
  assert.deepEqual(own, []);
});
test('offline members get a notification instead', async () => {
  const c = await newConversation('asha', 'offline-olga');
  const asha = await connect(one.url, 'asha');
  await send(asha.socket, c, 'read this later');
  await until(() => world.offline.some((o) => o.userId === 'offline-olga'), 'notification');
});
