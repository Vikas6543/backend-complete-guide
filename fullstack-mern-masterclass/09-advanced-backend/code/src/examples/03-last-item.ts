// npm run ex src/examples/03-last-item.ts
// 50 customers want the last 10 pieces at the same moment.
import { withMongo } from './world.ts';

await withMongo(async (db) => {
  const products = db.collection<{ _id: string; stock: number; version: number }>('products');
  const run = async (name: string, buy: () => Promise<boolean>) => {
    await products.replaceOne({ _id: 'kb' }, { stock: 10, version: 0 }, { upsert: true });
    const sold = (await Promise.all(Array.from({ length: 50 }, buy))).filter(Boolean).length;
    console.log(name.padEnd(30), `sold ${sold} of 10, stock says ${(await products.findOne({ _id: 'kb' }))!.stock}`);
  };
  await run('read, then write', async () => {
    const product = (await products.findOne({ _id: 'kb' }))!;
    if (product.stock < 1) return false;
    await products.updateOne({ _id: 'kb' }, { $set: { stock: product.stock - 1 } });
    return true;
  });
  await run('condition in the update', async () => (await products.updateOne({ _id: 'kb', stock: { $gte: 1 } }, { $inc: { stock: -1 } })).modifiedCount === 1);
  let conflicts = 0;
  await run('version number, with retries', async () => {
    for (;;) {
      const product = (await products.findOne({ _id: 'kb' }))!;
      if (product.stock < 1) return false;
      const result = await products.updateOne({ _id: 'kb', version: product.version }, { $set: { stock: product.stock - 1 }, $inc: { version: 1 } });
      if (result.modifiedCount === 1) return true;
      conflicts++;
    }
  });
  console.log('conflicts that had to be repeated:', conflicts);
});
