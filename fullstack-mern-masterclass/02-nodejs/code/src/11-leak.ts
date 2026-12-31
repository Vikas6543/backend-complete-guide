// npm run ex -- --expose-gc src/11-leak.ts
import { EventEmitter } from 'node:events';

const gc = globalThis.gc;
if (!gc) throw new Error('Run with --expose-gc');
const heapMb = () => { gc(); return process.memoryUsage().heapUsed / 1_048_576; };

const priceFeed = new EventEmitter(); // lives as long as the process
priceFeed.setMaxListeners(0); // hides the warning that would have caught this

function leakyRequest() {
  const body = new Array<number>(2_000).fill(1);
  priceFeed.on('price', () => body.length); // never removed, keeps body alive
}
function fixedRequest() {
  const body = new Array<number>(2_000).fill(1);
  const listener = () => body.length;
  priceFeed.on('price', listener);
  try { /* handle the request */ } finally { priceFeed.off('price', listener); }
}
for (const [name, request] of [['fixed', fixedRequest], ['leaky', leakyRequest]] as const) {
  const before = heapMb();
  for (let i = 0; i < 2_000; i++) request();
  console.log(`${name}: +${(heapMb() - before).toFixed(0)}MB, listeners: ${priceFeed.listenerCount('price')}`);
}
