// npm run ex src/examples/02-deep-pages.ts
import { median, withMongo } from './world.ts';

await withMongo(async (db) => {
  const products = db.collection<{ _id: number; pricePaise: number; name: string; description: string }>('products');
  for (let part = 0; part < 10; part++) await products.insertMany(Array.from({ length: 10_000 }, (_, i) => { const _id = part * 10_000 + i; return { _id, pricePaise: (_id * 7919) % 100_003, name: `Product ${_id}`, description: 'x'.repeat(500) }; }));
  await products.createIndex({ pricePaise: 1, _id: 1 });
  const page = 20, skip = 90_000;
  const sort = { pricePaise: 1, _id: 1 } as const;
  const last = (await products.find().sort(sort).skip(skip - 1).limit(1).toArray())[0]!;

  console.log('page 1:                     ', await median(() => products.find().sort(sort).limit(page).toArray()));
  console.log('page 4501 with skip:        ', await median(() => products.find().sort(sort).skip(skip).limit(page).toArray()));
  const next = { $or: [{ pricePaise: { $gt: last.pricePaise } }, { pricePaise: last.pricePaise, _id: { $gt: last._id } }] };
  console.log('page 4501 after the last one:', await median(() => products.find(next).sort(sort).limit(page).toArray()));
  const [a, b] = await Promise.all([products.find().sort(sort).skip(skip).limit(page).toArray(), products.find(next).sort(sort).limit(page).toArray()]);
  console.log('same result:', JSON.stringify(a) === JSON.stringify(b));
});
