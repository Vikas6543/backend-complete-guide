import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createApp, UnauthenticatedError } from '../src/app.ts';
import { UploadService } from '../src/files/upload.service.ts';
import type { ObjectStore } from '../src/files/s3.ts';
import { IdempotencyStore } from '../src/idempotency/idempotency.ts';
import { FAKE, startFakeRazorpay } from '../src/payments/fake-razorpay.ts';
import { PaymentService, type Order } from '../src/payments/payment.service.ts';
import { Razorpay } from '../src/payments/razorpay.ts';
import { serve, setupMongo } from './helpers.ts';

const { client, newDb } = await setupMongo();

async function setup() {
  const fake = await startFakeRazorpay();
  after(() => fake.stop());
  const db = newDb();
  const orders = db.collection<Order>('orders');
  const payments = new PaymentService(client, db, new Razorpay({ ...FAKE, http: { baseUrl: fake.url, baseMs: 1 } }), { backoffMs: 0 });
  await payments.createIndexes();
  await orders.insertMany([{ _id: 'o1', userId: 'asha', totalPaise: 49_900, status: 'pending' }, { _id: 'cheap', userId: 'asha', totalPaise: 100, status: 'pending' }]);
  const status = async (id = 'o1') => (await orders.findOne({ _id: id }))!.status;
  const hook = async (event: string, paymentId: string) => { const w = fake.webhook(event, paymentId); await payments.receiveWebhook(w.body, w.signature, w.eventId); return payments.processWebhooks(); };
  return { fake, db, orders, payments, status, hook };
}
test('the normal way: checkout, pay, confirm', async () => {
  const { fake, payments, status } = await setup();
  const { providerOrderId, amountPaise } = await payments.checkout('asha', 'o1');
  assert.equal(amountPaise, 49_900);
  assert.equal(await payments.confirm('asha', 'o1', fake.pay(providerOrderId)), 'paid');
  assert.equal(await status(), 'paid');
  await assert.rejects(payments.checkout('asha', 'o1'), { code: 'CONFLICT' });
});
test('browser, webhooks and check all at once: paid once, one email, no refund', async () => {
  const { fake, payments, status, hook } = await setup();
  const { providerOrderId } = await payments.checkout('asha', 'o1');
  const proof = fake.pay(providerOrderId);
  await Promise.all([payments.confirm('asha', 'o1', proof), payments.confirm('asha', 'o1', proof), hook('payment.captured', proof.paymentId), hook('payment.captured', proof.paymentId), payments.reconcile(0)]);
  assert.equal(await status(), 'paid');
  assert.equal((await payments.messages.counts()).waiting, 1);
  assert.equal((await payments.processRefunds()).done, 0);
});
test('parallel checkouts lead to one Razorpay order', async () => {
  const { payments } = await setup();
  const all = await Promise.all(Array.from({ length: 5 }, () => payments.checkout('asha', 'o1')));
  assert.equal(new Set(all.map((c) => c.providerOrderId)).size, 1);
});
test('attacks: foreign order, wrong signature, a cheaper payment for a dear order', async () => {
  const { fake, payments, status } = await setup();
  await assert.rejects(payments.checkout('eve', 'o1'), { code: 'NOT_FOUND' });
  const [dear, cheap] = [await payments.checkout('asha', 'o1'), await payments.checkout('asha', 'cheap')];
  const proof = fake.pay(dear.providerOrderId, { status: 'failed' });
  await assert.rejects(payments.confirm('asha', 'o1', { ...proof, signature: 'a'.repeat(64) }), { code: 'INVALID_SIGNATURE' });
  await assert.rejects(payments.confirm('asha', 'o1', { ...proof, signature: 'short' }), { code: 'INVALID_SIGNATURE' });
  await assert.rejects(payments.confirm('asha', 'o1', fake.pay(cheap.providerOrderId)), { code: 'INVALID_SIGNATURE' });
  assert.equal(await payments.confirm('asha', 'o1', proof), 'processing'); // a valid signature, but no money
  const forged = JSON.stringify({ event: 'payment.captured' });
  await assert.rejects(payments.receiveWebhook(forged, 'b'.repeat(64), 'e1'), { code: 'INVALID_SIGNATURE' });
  assert.equal(await status(), 'pending');
});
test('webhooks in the wrong order, and failed attempts before a success', async () => {
  const { fake, payments, status, hook } = await setup();
  const { providerOrderId } = await payments.checkout('asha', 'o1');
  const failed = fake.pay(providerOrderId, { status: 'failed' });
  const good = fake.pay(providerOrderId);
  await hook('payment.captured', good.paymentId);
  await hook('payment.failed', failed.paymentId);
  fake.payments.get(good.paymentId)!.status = 'authorized';
  await hook('payment.authorized', good.paymentId);
  assert.equal(await status(), 'paid');
});
test('money that we cannot use is returned once: paid twice, cancelled order, wrong amount', async () => {
  const { fake, payments, orders, status } = await setup();
  const one = await payments.checkout('asha', 'o1');
  assert.equal(await payments.confirm('asha', 'o1', fake.pay(one.providerOrderId)), 'paid');
  const second = fake.pay(one.providerOrderId);
  assert.deepEqual([await payments.confirm('asha', 'o1', second), await payments.confirm('asha', 'o1', second)], ['refunding', 'refunding']);
  const two = await payments.checkout('asha', 'cheap');
  assert.equal(await payments.confirm('asha', 'cheap', fake.pay(two.providerOrderId, { amount: 1 })), 'refunding');
  await orders.updateOne({ _id: 'cheap' }, { $set: { status: 'cancelled' } });
  assert.equal(await payments.confirm('asha', 'cheap', fake.pay(two.providerOrderId)), 'refunding');
  fake.troubles.push('answer lost', 'error', 'error'); // the first refund needs a second run
  await payments.processRefunds();
  await payments.processRefunds();
  assert.deepEqual([...fake.refunds.values()].map((r) => r.amount).sort((a, b) => a - b), [1, 100, 49_900]);
  assert.deepEqual([await status('o1'), await status('cheap')], ['paid', 'cancelled']);
});
test('no browser and no webhook: the regular check finds the payment', async () => {
  const { fake, payments, status } = await setup();
  const { providerOrderId } = await payments.checkout('asha', 'o1');
  assert.equal(await payments.reconcile(0), 0);
  fake.pay(providerOrderId);
  assert.equal(await payments.reconcile(60_000), 0); // too young: give the webhook a chance
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await payments.reconcile(0), 1);
  assert.equal(await status(), 'paid');
});
test('over HTTP: raw webhook body, idempotent checkout, clean errors', async () => {
  const { fake, db, payments, status } = await setup();
  const errors: unknown[] = [];
  const url = await serve(createApp({
    payments, uploads: new UploadService(db, {} as ObjectStore), idempotency: new IdempotencyStore(db), onError: (e) => errors.push(e),
    userId: (req) => { const user = req.get('user'); if (!user) throw new UnauthenticatedError(); return user; },
  }));
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', user: 'asha', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: (text.startsWith('{') ? JSON.parse(text) : text) as { data: { providerOrderId: string } } };
  };
  const key = { 'idempotency-key': 'checkout-0001' };
  const first = await post('/payments/checkout', { orderId: 'o1' }, key);
  assert.deepEqual(await post('/payments/checkout', { orderId: 'o1' }, key), first);
  assert.equal(first.status, 201);
  assert.equal((await post('/payments/checkout', { orderId: 'o1', amount: 1 }, { 'idempotency-key': 'checkout-0002' })).status, 400);
  assert.equal((await post('/payments/checkout', { orderId: 'o1' }, { ...key, user: '' })).status, 401);
  const paid = fake.pay(first.body.data.providerOrderId);
  const w = fake.webhook('payment.captured', paid.paymentId);
  const pretty = JSON.stringify(JSON.parse(w.body), null, 2);
  const headers = { 'x-razorpay-signature': w.signature, 'x-razorpay-event-id': w.eventId };
  assert.equal((await post('/webhooks/razorpay', pretty, headers)).status, 400); // same data, other bytes
  assert.equal((await post('/webhooks/razorpay', w.body, headers)).status, 200);
  await payments.processWebhooks();
  assert.equal(await status(), 'paid');
  fake.troubles.push('error', 'error', 'error');
  assert.equal((await post('/payments/checkout', { orderId: 'cheap' }, { 'idempotency-key': 'checkout-0003' })).status, 503);
  assert.equal((await post('/payments/checkout', { orderId: 'cheap' }, { 'idempotency-key': 'checkout-0003' })).status, 201);
  assert.equal(errors.length, 1);
});
