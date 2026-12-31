import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ChatClient } from '../src/client/chat-client.ts';
import { startWorld } from '../src/dev/world.ts';
import { until } from './helpers.ts';

let world: Awaited<ReturnType<typeof startWorld>>;
let one: Awaited<ReturnType<typeof world.startServer>>, two: typeof one;
const clients: ChatClient[] = [];
before(async () => { world = await startWorld(() => {}); [one, two] = await Promise.all([world.startServer(), world.startServer()]); });
after(async () => { clients.forEach((c) => c.close()); await world.stop(); });

async function open(url: string, user: string, conversation: string, lifetimeMs?: number) {
  const tokens = { asked: 0 };
  const client = new ChatClient({ url, getToken: () => { tokens.asked++; return world.tokens.sign(user, tokens.asked === 1 ? lifetimeMs : undefined); }, onChange: () => {}, timeoutMs: 1_000 });
  clients.push(client);
  client.open(conversation);
  await until(() => client.socket.connected, 'connected');
  return { client, tokens, texts: () => client.messages(conversation).map((m) => m.text) };
}
const add = (conversationId: string, text: string) => world.store.addMessage({ conversationId, senderId: 'ravi', clientId: randomUUID(), text });
const newConversation = async () => { const id = randomUUID(); await world.store.create(id, ['asha', 'ravi']); return id; };

test('long history is loaded in pages, and typing order is kept', async () => {
  const c = await newConversation();
  for (let i = 0; i < 120; i++) await add(c, `old ${i}`);
  const { client, texts } = await open(one.url, 'asha', c);
  await until(() => texts().length === 120, 'history');
  for (const text of ['a', 'b', 'c']) client.send(c, text);
  assert.equal(client.waiting(c).length, 3);
  await until(() => texts().length === 123, 'own messages');
  assert.deepEqual(texts().slice(-3), ['a', 'b', 'c']);
  assert.equal(client.waiting(c).length, 0);
});
test('messages written during a break arrive after it, each once', async () => {
  const c = await newConversation();
  const { client, texts } = await open(two.url, 'asha', c);
  await add(c, 'm1');                    // stored, but not announced: the client cannot know yet
  client.socket.io.engine.close();       // the network breaks
  await until(() => !client.socket.connected, 'broken');
  client.send(c, 'written offline');
  await add(c, 'm2');
  await until(() => texts().length === 3, 'everything');
  assert.deepEqual([...texts()].sort(), ['m1', 'm2', 'written offline']);
  assert.deepEqual(client.messages(c).map((m) => m.seq), [1, 2, 3]);
});
test('a gap in the numbers is noticed and filled', async () => {
  const c = await newConversation();
  const asha = await open(one.url, 'asha', c);
  const ravi = await open(two.url, 'ravi', c);
  await add(c, 'lost on the way');
  ravi.client.send(c, 'arrives');
  await until(() => asha.texts().length === 2, 'both');
  assert.deepEqual(asha.texts(), ['lost on the way', 'arrives']);
});
test('an expired token leads to a new one without the user noticing', async () => {
  const c = await newConversation();
  const { client, tokens } = await open(one.url, 'asha', c, 1_000);
  await until(() => tokens.asked === 2 && client.socket.connected, 'new token');
  client.send(c, 'still here');
  await until(() => client.messages(c).length === 1, 'sent');
});
test('hopeless messages are marked, and do not block the others', async () => {
  const c = await newConversation();
  const { client, texts } = await open(one.url, 'asha', c);
  client.send('not-my-conversation', 'x');
  client.send(c, 'fine');
  await until(() => texts().length === 1, 'the good one');
  assert.equal(client.waiting('not-my-conversation')[0]?.failed, true);
});
