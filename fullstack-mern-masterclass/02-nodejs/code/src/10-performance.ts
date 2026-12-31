// npm run ex src/10-performance.ts
// Measure before optimising: same result, very different cost.
import { performance } from 'node:perf_hooks';

const users = Array.from({ length: 5_000 }, (_, i) => ({ id: i, name: `user-${i}` }));
const orders = Array.from({ length: 5_000 }, (_, i) => ({ id: i, userId: (i * 7) % 5_000 }));

const viaFind = () => orders.map((o) => users.find((u) => u.id === o.userId)?.name);
const viaMap = () => {
  const byId = new Map(users.map((u) => [u.id, u.name]));
  return orders.map((o) => byId.get(o.userId));
};
function median(fn: () => unknown, runs = 7): number {
  const times = Array.from({ length: runs }, () => {
    const start = performance.now();
    fn();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return times[Math.floor(runs / 2)] as number;
}
console.log('same result:', JSON.stringify(viaFind()) === JSON.stringify(viaMap()));
console.log(`find inside map: ${median(viaFind).toFixed(1)}ms`);
console.log(`lookup Map:      ${median(viaMap).toFixed(1)}ms`);
