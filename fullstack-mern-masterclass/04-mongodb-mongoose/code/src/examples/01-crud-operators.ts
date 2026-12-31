// npm run ex src/examples/01-crud-operators.ts
import { lesson } from '../lib/lesson-db.ts';

interface Product { sku: string; price: number; tags: string[]; stock: number; views?: number; reviews: { user: string; stars: number }[] }

await lesson(async ({ db }) => {
  const products = db.collection<Product>('products');
  await products.insertMany([
    { sku: 'KB-1', price: 5000, tags: ['wireless', 'rgb'], stock: 3, reviews: [{ user: 'a', stars: 5 }, { user: 'b', stars: 2 }] },
    { sku: 'KB-2', price: 3000, tags: ['wired'], stock: 0, reviews: [{ user: 'a', stars: 3 }] },
    { sku: 'MS-1', price: 1500, tags: ['wireless'], stock: 9, reviews: [] },
  ]);
  const skus = async (filter: object) => (await products.find(filter).sort({ sku: 1 }).toArray()).map((p) => p.sku);

  console.log('comparison:', await skus({ price: { $gte: 2000, $lt: 6000 } }));
  console.log('$in on an array field:', await skus({ tags: { $in: ['rgb', 'wired'] } }));
  console.log('$or:', await skus({ $or: [{ stock: 0 }, { price: { $lt: 2000 } }] }));

  // The classic array trap: the two conditions may be met by DIFFERENT elements.
  console.log('dot notation:', await skus({ 'reviews.user': 'b', 'reviews.stars': 5 }));
  console.log('$elemMatch:  ', await skus({ reviews: { $elemMatch: { user: 'b', stars: 5 } } }));

  await products.updateOne({ sku: 'MS-1' }, { $inc: { stock: -1, views: 1 }, $addToSet: { tags: 'sale' }, $set: { price: 1200 } });
  await products.updateOne({ sku: 'KB-1', 'reviews.user': 'b' }, { $set: { 'reviews.$.stars': 4 } });
  console.log(await products.findOne({ sku: 'MS-1' }, { projection: { _id: 0, reviews: 0 } }));
  console.log('updated review:', (await products.findOne({ sku: 'KB-1' }))?.reviews[1]);

  const upsert = await products.updateOne({ sku: 'NEW' }, { $set: { price: 1 }, $setOnInsert: { stock: 0, tags: [], reviews: [] } }, { upsert: true });
  console.log('upsert matched', upsert.matchedCount, 'inserted', upsert.upsertedCount);
  console.log('null also matches missing fields:', await skus({ views: null }));
});
