// npm run demo
import { setTimeout as sleep } from 'node:timers/promises';
import { ChatClient } from './client/chat-client.ts';
import { startWorld } from './dev/world.ts';

const world = await startWorld((error) => console.error(error));
await world.store.create('general', ['asha', 'ravi', 'meena']);
const presence = { prefix: 'demo', graceMs: 300, sweepMs: 100 };
const [one, two] = await Promise.all([world.startServer({ presence }), world.startServer({ presence })]);
const connect = (user: string, url: string) => {
  const client = new ChatClient({ url, getToken: () => world.tokens.sign(user), onChange: () => {} });
  client.open('general');
  return client;
};
const until = async (done: () => boolean) => { while (!done()) await sleep(10); };
const texts = (client: ChatClient) => client.messages('general').map((m) => `${m.seq}:${m.text}`).join('  ');

const ravi = connect('ravi', two.url);
ravi.socket.on('presence', ({ userId, online }) => console.log(`ravi sees: ${userId} is ${online ? 'online' : 'offline'}`));
ravi.socket.on('typing', ({ userId }) => console.log(`ravi sees: ${userId} is typing...`));
await until(() => ravi.socket.connected);
await sleep(200);
const asha = connect('asha', one.url); // another server
await until(() => asha.socket.connected);
await sleep(200);

asha.socket.emit('typing', { conversationId: 'general', active: true });
await sleep(50);
asha.send('general', 'hello from server 1');
await until(() => ravi.messages('general').length === 1);
console.log('ravi has: ', texts(ravi));
console.log('meena is offline, so a push message is created:', world.offline.map((o) => o.text));

ravi.socket.io.engine.close(); // the network breaks
asha.send('general', 'are you there?');
asha.send('general', 'hello??');
await until(() => ravi.messages('general').length === 3);
console.log('ravi has: ', texts(ravi), ' (after reconnecting)');

asha.close();
await sleep(700);
ravi.close();
await world.stop();
