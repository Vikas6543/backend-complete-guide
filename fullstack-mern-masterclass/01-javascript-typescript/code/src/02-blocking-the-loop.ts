// Shows that synchronous CPU work delays every other user of the process.
// npm run ex src/02-blocking-the-loop.ts
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setImmediate as yieldToLoop, setTimeout as sleep } from 'node:timers/promises';

const ITEMS = 60_000_000;

function sumBlocking(n: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) total += i % 7;
  return total;
}

// Same work in slices, giving the loop a turn between them.
async function sumInSlices(n: number, slice = 1_000_000): Promise<number> {
  let total = 0;
  for (let start = 0; start < n; start += slice) {
    const end = Math.min(start + slice, n);
    for (let i = start; i < end; i++) total += i % 7;
    await yieldToLoop();
  }
  return total;
}

async function measure(label: string, work: () => number | Promise<number>) {
  const delay = monitorEventLoopDelay({ resolution: 5 });
  delay.enable();
  await sleep(50);
  const started = performance.now();
  const result = await work();
  const took = performance.now() - started;
  await sleep(50);
  delay.disable();
  const worst = delay.max / 1e6; // histogram values are nanoseconds
  console.log(`${label}: result=${result} took=${took.toFixed(0)}ms worst loop delay=${worst.toFixed(0)}ms`);
}

await measure('blocking', () => sumBlocking(ITEMS));
await measure('sliced  ', () => sumInSlices(ITEMS));
