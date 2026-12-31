import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Outbox } from '../src/messaging/outbox.ts';

let server: MongoMemoryReplSet, client: MongoClient, db: Db, outbox: Outbox;
before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await new MongoClient(server.getUri()).connect();
});
beforeEach(async () => { db = client.db('outbox'); await db.dropDatabase(); outbox = new Outbox(db); await outbox.createIndexes(); });
after(async () => { await client.close(); await server.stop(); });

const placeOrder = (n: number, fail = false) => client.withSession((session) => session.withTransaction(async () => {
  await db.collection('orders').insertOne({ n }, { session });
  await outbox.add('order.placed', { n }, session);
  if (fail) throw new Error('crash');
}));
test('the order and its message are saved together or not at all', async () => {
  await assert.rejects(placeOrder(1, true));
  assert.equal(await db.collection('orders').countDocuments() + await db.collection('outbox').countDocuments(), 0);
  await placeOrder(2);
  const sent: unknown[] = [];
  assert.equal(await outbox.relay(async (m) => { sent.push(m.payload); }), 1);
  assert.deepEqual(sent, [{ n: 2 }]);
  assert.equal(await outbox.relay(async () => assert.fail('nothing is left')), 0);
});
test('several relays share the work without sending twice', async () => {
  for (let n = 0; n < 10; n++) await placeOrder(n);
  const sent: string[] = [];
  await Promise.all([1, 2, 3].map(() => outbox.relay(async (m) => { sent.push(m._id); })));
  assert.equal(sent.length, 10);
  assert.equal(new Set(sent).size, 10);
});
test('a failed send is tried again after the lease, with the same id', async () => {
  await placeOrder(1);
  const ids: string[] = [];
  await outbox.relay(async (m) => { ids.push(m._id); throw new Error('broker down'); }, { leaseMs: 100 });
  assert.equal(await outbox.relay(async () => {}), 0); // still locked
  await new Promise((r) => setTimeout(r, 130));
  assert.equal(await outbox.relay(async (m) => { ids.push(m._id); }), 1);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
});
