import { randomUUID } from 'node:crypto';
import type { Collection, Db, MongoClient } from 'mongodb';
import { z } from 'zod';
import { MongoQueue, type QueueOptions } from '../jobs/mongo-queue.ts';
import { ProviderPayment, type Razorpay } from './razorpay.ts';

export interface Order { _id: string; userId: string; totalPaise: number; status: 'pending' | 'paid' | 'cancelled' }
export interface Payment { _id: string; orderId: string; amountPaise: number; status: 'open' | 'paid'; providerOrderId: string | null; providerPaymentId: string | null; createdAt: Date; checkedAt: Date }
export type Outcome = 'paid' | 'processing' | 'refunding';
export class PaymentError extends Error {
  readonly code: 'NOT_FOUND' | 'CONFLICT' | 'INVALID_SIGNATURE';
  constructor(code: PaymentError['code']) { super(code); this.code = code; }
}
const WebhookBody = z.object({ event: z.string(), payload: z.object({ payment: z.object({ entity: ProviderPayment }) }) });

/**
 * Three ways lead to "paid": the customer's browser, the webhook, and a regular
 * check. Each of them can be missing, late or repeated. All use settle().
 */
export class PaymentService {
  readonly #client: MongoClient;
  readonly #orders: Collection<Order>;
  readonly #payments: Collection<Payment>;
  readonly #razorpay: Razorpay;
  readonly #webhooks: MongoQueue<string>;
  readonly #refunds: MongoQueue<{ paymentId: string; amountPaise: number; reason: string }>;
  readonly messages: MongoQueue<{ type: 'order.paid'; orderId: string }>;

  constructor(client: MongoClient, db: Db, razorpay: Razorpay, queue: QueueOptions = {}) {
    this.#client = client;
    this.#razorpay = razorpay;
    this.#orders = db.collection<Order>('orders');
    this.#payments = db.collection<Payment>('payments');
    this.#webhooks = new MongoQueue(db, 'webhooks', queue);
    this.#refunds = new MongoQueue(db, 'refunds', queue);
    this.messages = new MongoQueue(db, 'messages', queue);
  }
  async createIndexes(): Promise<void> {
    await this.#payments.createIndex({ orderId: 1 }, { unique: true });
    await this.#payments.createIndex({ providerOrderId: 1 }, { unique: true, partialFilterExpression: { providerOrderId: { $type: 'string' } } });
    await this.#payments.createIndex({ status: 1, checkedAt: 1 });
    await Promise.all([this.#webhooks.createIndexes(), this.#refunds.createIndexes(), this.messages.createIndexes()]);
  }

  /** Step 1. The amount comes from our database, never from the browser. */
  async checkout(userId: string, orderId: string) {
    const order = await this.#orders.findOne({ _id: orderId, userId });
    if (!order) throw new PaymentError('NOT_FOUND');
    if (order.status !== 'pending') throw new PaymentError('CONFLICT');
    const now = new Date();
    const payment = await this.#payments.findOneAndUpdate(
      { orderId },
      { $setOnInsert: { _id: randomUUID(), amountPaise: order.totalPaise, status: 'open' as const, providerOrderId: null, providerPaymentId: null, createdAt: now, checkedAt: now } },
      { upsert: true, returnDocument: 'after' },
    );
    let providerOrderId = payment!.providerOrderId;
    if (!providerOrderId) {
      const created = await this.#razorpay.createOrder({ amountPaise: payment!.amountPaise, receipt: payment!._id });
      // Two parallel checkouts may both create one. The first to be stored is used.
      await this.#payments.updateOne({ orderId, providerOrderId: null }, { $set: { providerOrderId: created } });
      providerOrderId = (await this.#payments.findOne({ orderId }))!.providerOrderId!;
    }
    return { keyId: this.#razorpay.keyId, providerOrderId, amountPaise: payment!.amountPaise, currency: 'INR' };
  }

  /** Step 2a. The browser says "paid". Good for a fast answer, but it may never come. */
  async confirm(userId: string, orderId: string, proof: { paymentId: string; signature: string }): Promise<Outcome> {
    if (!(await this.#orders.findOne({ _id: orderId, userId }))) throw new PaymentError('NOT_FOUND');
    const payment = await this.#payments.findOne({ orderId });
    if (!payment?.providerOrderId) throw new PaymentError('NOT_FOUND');
    // Use OUR order ID. With the one from the browser, an old, cheaper payment could be shown again.
    if (!this.#razorpay.isCheckoutSignature(payment.providerOrderId, proof.paymentId, proof.signature)) throw new PaymentError('INVALID_SIGNATURE');
    return this.#settle(await this.#razorpay.payment(proof.paymentId));
  }

  /** Step 2b. Only store the event, so that the answer is fast. */
  async receiveWebhook(rawBody: string, signature: string, eventId: string): Promise<void> {
    if (!this.#razorpay.isWebhookSignature(rawBody, signature)) throw new PaymentError('INVALID_SIGNATURE');
    await this.#webhooks.add(eventId, rawBody);
  }
  processWebhooks() {
    return this.#webhooks.process(async (rawBody) => {
      const body = WebhookBody.safeParse(JSON.parse(rawBody));
      if (body.success && body.data.event === 'payment.captured') await this.#settle(body.data.payload.payment.entity); // others are ignored on purpose
    });
  }

  /** Step 2c. The browser was closed and the webhook was lost? Ask. */
  async reconcile(olderThanMs = 10 * 60_000): Promise<number> {
    let settled = 0;
    // Fixed once. Inside the loop, a payment that was just checked could become due again, forever.
    const start = Date.now();
    const due = new Date(start - olderThanMs);
    const notOlderThan = new Date(start - 7 * 24 * 3600_000);
    for (;;) {
      const payment = await this.#payments.findOneAndUpdate({ status: 'open', providerOrderId: { $type: 'string' }, checkedAt: { $lte: due }, createdAt: { $gte: notOlderThan } }, { $set: { checkedAt: new Date() } });
      if (!payment) return settled;
      const all = await this.#razorpay.paymentsOf(payment.providerOrderId!);
      for (const found of all) if (found.status === 'captured' && (await this.#settle(found)) === 'paid') settled++;
    }
  }
  processRefunds() {
    return this.#refunds.process(async ({ paymentId, amountPaise }, { id }) => { await this.#razorpay.refund(paymentId, amountPaise, id); });
  }

  /** The only place that marks something as paid. Safe to call any number of times, in any order. */
  async #settle(found: ProviderPayment): Promise<Outcome> {
    if (found.status !== 'captured') return 'processing';
    return this.#client.withSession((session) => session.withTransaction(async (): Promise<Outcome> => {
      const payment = await this.#payments.findOne({ providerOrderId: found.order_id }, { session });
      if (!payment) return 'processing'; // not from this shop, for example a payment link
      if (payment.providerPaymentId === found.id) return 'paid';

      const problem = found.amount !== payment.amountPaise || found.currency !== 'INR' ? 'wrong amount'
        : payment.status === 'paid' ? 'paid twice'
        : (await this.#orders.updateOne({ _id: payment.orderId, status: 'pending' }, { $set: { status: 'paid' } }, { session })).modifiedCount === 0 ? 'order was cancelled'
        : null;
      if (problem) {
        // The money is with us, but we cannot use it. Give it back exactly once.
        await this.#refunds.add(`refund-${found.id}`, { paymentId: found.id, amountPaise: found.amount, reason: problem }, session);
        return 'refunding';
      }
      await this.#payments.updateOne({ _id: payment._id }, { $set: { status: 'paid', providerPaymentId: found.id } }, { session });
      await this.messages.add(`order-paid-${payment.orderId}`, { type: 'order.paid', orderId: payment.orderId }, session);
      return 'paid';
    }));
  }
}
