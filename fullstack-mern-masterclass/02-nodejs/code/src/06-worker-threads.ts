// npm run ex src/06-worker-threads.ts
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { WorkerPool } from './lib/worker-pool.ts';

const pool = new WorkerPool<number, number>(new URL('./workers/primes.mjs', import.meta.url), 4);
await pool.run(10); // let one worker start before measuring

const delay = monitorEventLoopDelay({ resolution: 5 });
delay.enable();
const start = performance.now();
const results = await Promise.all(Array.from({ length: 4 }, () => pool.run(2_000_000)));
delay.disable();
console.log('primes:', results[0], 'x', results.length);
console.log(`took ${(performance.now() - start).toFixed(0)}ms, worst main-thread delay ${(delay.max / 1e6).toFixed(0)}ms`);
await pool.run('bad' as unknown as number).catch((e: Error) => console.log('task failed:', e.message));
console.log('pool still works:', await pool.run(100));
await pool.close();
