// npm run ex src/examples/06-concurrency.ts
import { Schema } from 'mongoose';
import { lesson } from '../lib/lesson-db.ts';

interface Item { name: string; stock: number }

await lesson(async ({ db }) => {
  const Items = db.model<Item>('Item', new Schema<Item>({ name: String, stock: Number }, { optimisticConcurrency: true }));
  const { _id } = await Items.create({ name: 'Keyboard', stock: 100 });
  const stock = async () => (await Items.findById(_id).orFail()).stock;
  const ten = <T>(work: () => Promise<T>) => Promise.allSettled(Array.from({ length: 10 }, work));

  await ten(async () => {
    const item = await Items.findById(_id).orFail().lean();
    await Items.updateOne({ _id }, { $set: { stock: item.stock - 1 } });
  });
  console.log('read, change, write: 10 sales, stock fell by less than 10:', 100 - await stock() < 10);

  await Items.updateOne({ _id }, { $set: { stock: 100 } });
  await ten(() => Items.updateOne({ _id }, { $inc: { stock: -1 } }));
  console.log('atomic $inc: stock =', await stock());

  // Two people edit the same document. The second save is refused.
  const [first, second] = await Promise.all([Items.findById(_id).orFail(), Items.findById(_id).orFail()]);
  first.name = 'Keyboard A';
  await first.save();
  second.name = 'Keyboard B';
  await second.save().catch((e: Error) => console.log('second save:', e.name));
  console.log('name kept:', (await Items.findById(_id).orFail()).name);
});
