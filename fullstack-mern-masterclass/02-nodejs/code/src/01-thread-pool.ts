// npm run ex src/01-thread-pool.ts
// pbkdf2 runs on libuv's thread pool (4 threads by default).
// The 5th job has to wait for a free thread, although the main thread is idle.
import { pbkdf2 } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';

const hash = promisify(pbkdf2);
const JOBS = 5;
const start = performance.now();
const finished: number[] = [];
await Promise.all(Array.from({ length: JOBS }, async () => {
  await hash('password', 'salt', 600_000, 64, 'sha512');
  finished.push(performance.now() - start);
}));
console.log('pool size:', process.env['UV_THREADPOOL_SIZE'] ?? '4 (default)');
finished.forEach((ms, i) => console.log(`job ${i + 1} finished at ${ms.toFixed(0)}ms`));
