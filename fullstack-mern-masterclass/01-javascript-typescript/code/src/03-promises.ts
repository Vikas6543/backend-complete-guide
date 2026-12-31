// npm run ex src/03-promises.ts
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { mapLimit, retry } from './lib/async.ts';

const time = async (label: string, fn: () => Promise<unknown>) => {
  const start = performance.now();
  await fn();
  console.log(`${label}: ~${Math.round((performance.now() - start) / 50) * 50}ms`);
};

const loadUser = () => sleep(100, { id: 'u1' });
const loadOrders = () => sleep(100, [{ id: 'o1' }]);

await time('sequential awaits', async () => {
  await loadUser();
  await loadOrders();
});
await time('Promise.all', () => Promise.all([loadUser(), loadOrders()]));

// Partial results are acceptable on a dashboard: use allSettled.
const widgets = await Promise.allSettled([
  loadUser(),
  Promise.reject(new Error('recommendations service is down')),
]);
console.log(widgets.map((w) => (w.status === 'fulfilled' ? 'ok' : `failed: ${w.reason.message}`)));

// Bounded concurrency: 10 jobs, 3 at a time.
let active = 0;
let peak = 0;
await mapLimit(Array.from({ length: 10 }, (_, i) => i), 3, async () => {
  peak = Math.max(peak, ++active);
  await sleep(20);
  active--;
});
console.log('peak concurrency:', peak);

// A timeout that really cancels the work, because the signal is passed down.
try {
  await sleep(5_000, undefined, { signal: AbortSignal.timeout(50) });
} catch (error) {
  console.log('timed out:', (error as Error).name, '| cause:', ((error as Error).cause as Error).name);
}

const value = await retry(async (attempt) => {
  if (attempt < 3) throw new Error('temporary failure');
  return `succeeded on attempt ${attempt}`;
}, { baseMs: 5 });
console.log(value);
