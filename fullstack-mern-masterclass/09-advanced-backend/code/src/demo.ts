// npm run demo
// One order, and nearly everything goes wrong on the way.
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { FAKE, startFakeRazorpay } from './payments/fake-razorpay.ts';
import { PaymentService, type Order } from './payments/payment.service.ts';
import { Razorpay } from './payments/razorpay.ts';

const [fake, server] = await Promise.all([startFakeRazorpay(), MongoMemoryReplSet.create({ replSet: { count: 1 } })]);
const client = await new MongoClient(server.getUri()).connect();
const db = client.db('shop');
const orders = db.collection<Order>('orders');
const payments = new PaymentService(client, db, new Razorpay({ ...FAKE, http: { baseUrl: fake.url, baseMs: 10 } }));
await payments.createIndexes();
await orders.insertMany(['o1', 'o2', 'o3'].map((_id) => ({ _id, userId: 'asha', totalPaise: 499_900, status: 'pending' as const })));
const status = async (id: string) => (await orders.findOne({ _id: id }))?.status;

console.log('1. Razorpay stores the order, but its answer is lost');
fake.troubles.push('answer lost');
const one = await payments.checkout('asha', 'o1');
console.log(`   repeated automatically: ${fake.orders.size} orders exist at Razorpay, we use ${one.providerOrderId}`);

console.log('2. The customer pays and closes the browser. The webhook arrives three times');
const paid = fake.pay(one.providerOrderId);
const hook = fake.webhook('payment.captured', paid.paymentId);
for (let i = 0; i < 3; i++) await payments.receiveWebhook(hook.body, hook.signature, hook.eventId);
console.log('   processed:', (await payments.processWebhooks()).done, '| order:', await status('o1'), '| emails to send:', (await payments.messages.counts()).waiting);

console.log('3. Another customer: no browser answer and no webhook at all');
const two = await payments.checkout('asha', 'o2');
fake.pay(two.providerOrderId);
console.log('   order before the regular check:', await status('o2'));
await payments.reconcile(0);
console.log('   order after it:                ', await status('o2'));

console.log('4. The order was cancelled while the customer was paying');
const three = await payments.checkout('asha', 'o3');
await orders.updateOne({ _id: 'o3' }, { $set: { status: 'cancelled' } });
const late = fake.pay(three.providerOrderId);
console.log('   result:', await payments.confirm('asha', 'o3', late));
fake.troubles.push('answer lost');
await payments.processRefunds();
console.log('   refunds at Razorpay, although the first answer was lost:', fake.refunds.size);

fake.stop();
await client.close();
await server.stop();
