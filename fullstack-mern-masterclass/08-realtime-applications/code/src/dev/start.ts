// npm run dev
// A chat server on port 3000 for your own React client. Data is lost when you stop it.
import { startWorld } from './world.ts';

const world = await startWorld((error) => console.error(error));
await world.store.create('general', ['asha', 'ravi']);
const { url } = await world.startServer({}, 3000);
console.log(`Chat server: ${url}   conversation: general   allowed origin: http://localhost:5173`);
for (const user of ['asha', 'ravi']) console.log(`\nToken for ${user} (8 hours):\n${await world.tokens.sign(user, 8 * 3600_000)}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void world.stop().then(() => process.exit()); });
