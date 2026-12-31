// npm run ex src/examples/07-text-search.ts
import { lesson } from '../lib/lesson-db.ts';

await lesson(async ({ db }) => {
  const products = db.collection('products');
  await products.insertMany([
    { name: 'Wireless mouse', about: 'Quiet clicks' },
    { name: 'Mouse pad', about: 'Works with any wireless mouse' },
    { name: 'Running shoes', about: 'For runners' },
  ]);
  await products.createIndex({ name: 'text', about: 'text' }, { weights: { name: 10, about: 1 } });
  const search = async (text: string) => (await products.find({ $text: { $search: text } })
    .project({ _id: 0, name: 1, score: { $meta: 'textScore' } }).sort({ score: { $meta: 'textScore' } }).toArray()).map((p) => p['name']);
  console.log('wireless:   ', await search('wireless'));
  console.log('run (stem): ', await search('run'));
  console.log('mouse -pad: ', await search('mouse -pad'));
  console.log('mou (part): ', await search('mou'));
});
