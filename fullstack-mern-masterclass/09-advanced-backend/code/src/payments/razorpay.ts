import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { HttpClient, type HttpClientOptions } from '../resilience/http-client.ts';

// Check foreign answers like user input, and keep only what we use.
export const ProviderPayment = z.object({
  id: z.string(), order_id: z.string().nullable(), amount: z.int(), currency: z.string(),
  status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
});
export type ProviderPayment = z.infer<typeof ProviderPayment>;

const hmacMatches = (secret: string, text: string, signature: string): boolean => {
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(text).digest(), Buffer.from(signature, 'hex'));
};
export interface RazorpayOptions { keyId: string; keySecret: string; webhookSecret: string; http?: Partial<HttpClientOptions> }

/** Adapter for the Razorpay API. Amounts are already in paise there. */
export class Razorpay {
  readonly keyId: string;
  readonly #o: RazorpayOptions;
  readonly #http: HttpClient;
  constructor(options: RazorpayOptions) {
    this.keyId = options.keyId;
    this.#o = options;
    this.#http = new HttpClient({
      baseUrl: 'https://api.razorpay.com', timeoutMs: 10_000,
      headers: { authorization: `Basic ${Buffer.from(`${options.keyId}:${options.keySecret}`).toString('base64')}` },
      ...options.http,
    });
  }
  /** Repeating is harmless: an order that nobody pays costs nothing. */
  async createOrder(input: { amountPaise: number; receipt: string }): Promise<string> {
    const answer = await this.#http.request({ method: 'POST', path: '/v1/orders', repeatable: true, body: { amount: input.amountPaise, currency: 'INR', receipt: input.receipt } });
    return z.object({ id: z.string() }).parse(answer).id;
  }
  async payment(id: string): Promise<ProviderPayment> { return ProviderPayment.parse(await this.#http.request({ path: `/v1/payments/${encodeURIComponent(id)}` })); }
  async paymentsOf(orderId: string): Promise<ProviderPayment[]> {
    return z.object({ items: z.array(ProviderPayment) }).parse(await this.#http.request({ path: `/v1/orders/${encodeURIComponent(orderId)}/payments` })).items;
  }
  /** Repeatable ONLY because of the idempotency header. */
  async refund(paymentId: string, amountPaise: number, key: string): Promise<string> {
    const answer = await this.#http.request({
      method: 'POST', path: `/v1/payments/${encodeURIComponent(paymentId)}/refund`, repeatable: true,
      headers: { 'x-refund-idempotency': key }, body: { amount: amountPaise },
    });
    return z.object({ id: z.string() }).parse(answer).id;
  }
  /** What the browser brings back after paying. Signed with the API secret. */
  isCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean { return hmacMatches(this.#o.keySecret, `${orderId}|${paymentId}`, signature); }
  /** What Razorpay's server sends. Signed with a DIFFERENT secret, over the raw body. */
  isWebhookSignature(rawBody: string, signature: string): boolean { return hmacMatches(this.#o.webhookSecret, rawBody, signature); }
}
