import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ProviderPayment } from './razorpay.ts';

export const FAKE = { keyId: 'rzp_test_fake', keySecret: 'fake-key-secret', webhookSecret: 'fake-webhook-secret' };
const hmac = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');

/** A stand-in for Razorpay that can behave badly on purpose. For tests and the demo only. */
export async function startFakeRazorpay() {
  const orders = new Map<string, { id: string; amount: number }>();
  const payments = new Map<string, ProviderPayment>();
  const refunds = new Map<string, { id: string; paymentId: string; amount: number }>();
  const calls: string[] = [];
  const troubles: ('error' | 'answer lost')[] = [];
  let n = 0;

  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push(`${req.method} ${req.url}`);
    const send = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (req.headers.authorization !== `Basic ${Buffer.from(`${FAKE.keyId}:${FAKE.keySecret}`).toString('base64')}`) return send(401, {});
    const trouble = troubles.shift();
    if (trouble === 'error') return send(500, { error: 'internal' });
    // "answer lost": do the work, then cut the connection.
    const answer = (status: number, data: unknown) => (trouble === 'answer lost' ? req.socket.destroy() : send(status, data));

    const [, , kind, id, action] = req.url!.split('/');
    if (req.method === 'POST' && kind === 'orders') {
      const order = { id: `order_${++n}`, amount: (JSON.parse(body) as { amount: number }).amount };
      orders.set(order.id, order);
      return answer(200, order);
    }
    if (kind === 'orders' && action === 'payments') return answer(200, { items: [...payments.values()].filter((p) => p.order_id === id) });
    const payment = payments.get(id ?? '');
    if (!payment) return answer(400, { error: { code: 'BAD_REQUEST_ERROR' } });
    if (action === 'refund') {
      const key = String(req.headers['x-refund-idempotency']);
      const refund = refunds.get(key) ?? { id: `rfnd_${++n}`, paymentId: payment.id, amount: (JSON.parse(body) as { amount: number }).amount };
      refunds.set(key, refund);
      return answer(200, refund);
    }
    return answer(200, payment);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, orders, payments, refunds, troubles,
    /** The customer pays in the Razorpay window. Returns what the browser receives. */
    pay(orderId: string, over: Partial<ProviderPayment> = {}) {
      const payment: ProviderPayment = { id: `pay_${String(++n).padStart(6, '0')}`, order_id: orderId, amount: orders.get(orderId)!.amount, currency: 'INR', status: 'captured', ...over };
      payments.set(payment.id, payment);
      return { paymentId: payment.id, signature: hmac(FAKE.keySecret, `${orderId}|${payment.id}`) };
    },
    /** What Razorpay would send to our server. */
    webhook(event: string, paymentId: string) {
      const body = JSON.stringify({ event, payload: { payment: { entity: payments.get(paymentId) } } });
      return { body, signature: hmac(FAKE.webhookSecret, body), eventId: `evt_${event}_${paymentId}` };
    },
    stop() { server.closeAllConnections(); server.close(); },
  };
}
