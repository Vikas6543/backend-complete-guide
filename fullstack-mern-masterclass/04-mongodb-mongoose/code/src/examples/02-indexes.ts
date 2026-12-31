// npm run ex src/examples/02-indexes.ts
import { lesson } from '../lib/lesson-db.ts';

interface Plan { stage: string; indexName?: string; inputStage?: Plan }

await lesson(async ({ db }) => {
  const products = db.collection('products');
  const categories = ['keyboards', 'mice', 'monitors', 'audio', 'cables'];
  await products.insertMany(Array.from({ length: 50_000 }, (_, i) => ({
    sku: `SKU-${i}`, category: categories[i % 5], price: (i * 7919) % 10_000, createdAt: new Date(1_700_000_000_000 + i * 60_000), description: 'x'.repeat(200),
  })));

  const show = async (label: string, cursor: { explain(v: 'executionStats'): Promise<unknown> }) => {
    const { executionStats: s } = await cursor.explain('executionStats') as {
      executionStats: { nReturned: number; totalKeysExamined: number; totalDocsExamined: number; executionStages: Plan };
    };
    const stages: string[] = [];
    for (let p: Plan | undefined = s.executionStages; p; p = p.inputStage) stages.push(p.stage);
    console.log(`${label.padEnd(26)} returned=${s.nReturned} keys=${s.totalKeysExamined} docs=${s.totalDocsExamined}  ${stages.join(' < ')}`);
  };

  await show('no index', products.find({ sku: 'SKU-49000' }));
  await products.createIndex({ sku: 1 }, { unique: true });
  await show('index on sku', products.find({ sku: 'SKU-49000' }));

  // Equality, Sort, Range: same fields, different order, very different work.
  await products.createIndex({ category: 1, price: 1, createdAt: -1 }, { name: 'E_R_S' });
  await products.createIndex({ category: 1, createdAt: -1, price: 1 }, { name: 'E_S_R' });
  const query = () => products.find({ category: 'mice', price: { $gte: 2_000 } }).sort({ createdAt: -1 }).limit(20);
  await show('equality, range, sort', query().hint('E_R_S'));
  await show('equality, sort, range', query().hint('E_S_R'));

  await show('covered query', products.find({ category: 'mice', price: { $lt: 50 } }, { projection: { _id: 0, price: 1 } }).hint('E_R_S'));
  await show('prefix missing', products.find({ price: 7 }));
  await show('deep skip', products.find().sort({ sku: 1 }).skip(40_000).limit(20));
  await show('cursor instead of skip', products.find({ sku: { $gt: 'SKU-45998' } }).sort({ sku: 1 }).limit(20));
});
