// npm run ex src/examples/03-aggregation.ts
import { lesson } from '../lib/lesson-db.ts';

await lesson(async ({ db }) => {
  await db.collection<{ _id: string; name: string }>('customers').insertMany([{ _id: 'c1', name: 'Asha' }, { _id: 'c2', name: 'Ravi' }]);
  const day = (d: string) => new Date(`${d}T10:00:00Z`);
  const orders = db.collection('orders');
  await orders.insertMany([
    { customerId: 'c1', status: 'paid', createdAt: day('2026-01-05'), items: [{ category: 'keyboards', total: 500 }, { category: 'mice', total: 100 }] },
    { customerId: 'c1', status: 'paid', createdAt: day('2026-02-05'), items: [{ category: 'mice', total: 200 }] },
    { customerId: 'c2', status: 'paid', createdAt: day('2026-02-09'), items: [{ category: 'keyboards', total: 900 }] },
    { customerId: 'c2', status: 'cancelled', createdAt: day('2026-02-10'), items: [{ category: 'keyboards', total: 9999 }] },
  ]);

  console.log('revenue by category:', await orders.aggregate([
    { $match: { status: 'paid' } },          // first, so an index can be used
    { $unwind: '$items' },                   // one document per item
    { $group: { _id: '$items.category', revenue: { $sum: '$items.total' }, sold: { $sum: 1 } } },
    { $sort: { revenue: -1 } },
    { $project: { _id: 0, category: '$_id', revenue: 1, sold: 1 } },
  ]).toArray());

  console.log('top customers with names:', await orders.aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: '$customerId', spent: { $sum: { $sum: '$items.total' } } } },
    { $sort: { spent: -1 } },
    { $limit: 10 },                          // before $lookup: join 10 rows, not all
    { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customer' } },
    { $set: { name: { $first: '$customer.name' } } },
    { $unset: 'customer' },
  ]).toArray());

  console.log('monthly, with running total:', await orders.aggregate([
    { $match: { status: 'paid' } },
    { $group: { _id: { $dateTrunc: { date: '$createdAt', unit: 'month', timezone: 'Asia/Kolkata' } }, revenue: { $sum: { $sum: '$items.total' } } } },
    { $setWindowFields: { sortBy: { _id: 1 }, output: { runningTotal: { $sum: '$revenue', window: { documents: ['unbounded', 'current'] } } } } },
    { $project: { _id: 0, month: { $dateToString: { date: '$_id', format: '%Y-%m', timezone: 'Asia/Kolkata' } }, revenue: 1, runningTotal: 1 } },
  ]).toArray());

  const [page] = await orders.aggregate([
    { $facet: { items: [{ $sort: { createdAt: -1 } }, { $limit: 1 }, { $project: { _id: 0, customerId: 1 } }], total: [{ $count: 'n' }] } },
  ]).toArray();
  console.log('page and count in one query:', JSON.stringify(page));
});
