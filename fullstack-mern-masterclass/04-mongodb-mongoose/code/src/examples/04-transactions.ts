// npm run ex src/examples/04-transactions.ts
import { lesson } from '../lib/lesson-db.ts';

await lesson(async ({ db }) => {
  interface Wallet { _id: string; balance: number }
  const wallets = db.collection<Wallet>('wallets');
  await wallets.insertMany([{ _id: 'a', balance: 100 }, { _id: 'b', balance: 0 }]);
  const show = async (label: string) =>
    console.log(label, Object.fromEntries((await wallets.find().sort({ _id: 1 }).toArray()).map((w) => [w._id, w.balance])));

  const debit = async () => wallets.updateOne({ _id: 'a' }, { $inc: { balance: -30 } });
  try {
    await debit();
    throw new Error('process crashed here');
  } catch { await show('without a transaction, money vanished:'); }
  await wallets.updateOne({ _id: 'a' }, { $set: { balance: 100 } });

  let attempts = 0;
  const transfer = async (amount: number, crash = false) => {
    const session = await db.startSession();
    try {
      await session.withTransaction(async () => {
        attempts++;
        const { modifiedCount } = await wallets.updateOne({ _id: 'a', balance: { $gte: amount } }, { $inc: { balance: -amount } }, { session });
        if (modifiedCount === 0) throw new Error('insufficient funds');
        if (crash) throw new Error('process crashed here');
        await wallets.updateOne({ _id: 'b' }, { $inc: { balance: amount } }, { session });
      });
    } finally { await session.endSession(); }
  };
  await transfer(30, true).catch(() => undefined);
  await show('crash inside a transaction, rolled back:');
  await transfer(30);
  await show('committed:');

  attempts = 0;
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => transfer(10)));
  await show('after 10 concurrent transfers of 10:');
  console.log('succeeded:', results.filter((r) => r.status === 'fulfilled').length, '| callback ran more often than 10 times:', attempts > 10);
});
