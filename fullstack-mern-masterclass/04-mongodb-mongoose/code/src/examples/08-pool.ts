// npm run ex src/examples/08-pool.ts
import { performance } from 'node:perf_hooks';
import { lesson } from '../lib/lesson-db.ts';

for (const maxPoolSize of [2, 10]) {
  await lesson(async ({ db }) => {
    const items = db.collection('items');
    await items.insertOne({ n: 1 });
    // A deliberately slow query: each holds a connection for about 100 ms.
    const slow = () => items.aggregate([{ $set: { x: { $function: { body: 'function() { sleep(100); return 1; }', args: [], lang: 'js' } } } }]).toArray();
    await slow(); // warm up
    const started = performance.now();
    await Promise.all(Array.from({ length: 10 }, slow));
    console.log(`pool of ${maxPoolSize}: 10 slow queries took ${Math.round((performance.now() - started) / 50) * 50}ms`);
  }, { maxPoolSize });
}
