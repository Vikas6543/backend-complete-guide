// npm run ex src/examples/01-n-plus-one.ts
import { BatchLoader } from '../performance/batch-loader.ts';
import { median, withMongo } from './world.ts';

await withMongo(async (db, commands) => {
  const orders = db.collection<{ _id: number; userId: number }>('orders');
  const users = db.collection<{ _id: number; name: string }>('users');
  await users.insertMany(Array.from({ length: 500 }, (_, i) => ({ _id: i, name: `User ${i}` })));
  await orders.insertMany(Array.from({ length: 200 }, (_, i) => ({ _id: i, userId: (i * 7) % 120 })));

  const measure = async (name: string, work: () => Promise<unknown>) => {
    await work();
    commands.count = 0;
    await work();
    console.log(name.padEnd(26), `${commands.count} queries`.padEnd(13), await median(work));
  };
  await measure('one query per order', async () => { for (const o of await orders.find().toArray()) await users.findOne({ _id: o.userId }); });
  await measure('batch loader', async () => {
    const loader = new BatchLoader<number, { name: string }>(async (ids) => new Map((await users.find({ _id: { $in: [...ids] } }).toArray()).map((u) => [u._id, u])));
    return Promise.all((await orders.find().toArray()).map((o) => loader.get(o.userId)));
  });
  await measure('$lookup', () => orders.aggregate([{ $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } }]).toArray());
});
