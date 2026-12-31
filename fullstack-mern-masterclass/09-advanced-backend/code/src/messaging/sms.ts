import { HttpError, NoAnswerError, type HttpClient } from '../resilience/http-client.ts';
import { CircuitOpenError } from '../resilience/circuit-breaker.ts';

/** In India the text itself is registered in advance (DLT). We only send its ID and the values. */
export interface Sms { to: string; template: 'login-code' | 'order-shipped'; values: Record<string, string> }
export interface SmsSender { send(sms: Sms): Promise<void> }

/** "98765 43210", "+91-98765-43210" and "09876543210" are the same person. Returns null if it is not an Indian mobile number. */
export function normalizeIndianMobile(input: string): string | null {
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(input.replace(/[\s()-]/g, ''));
  return match ? `+91${match[1]}` : null;
}

/** MSG91 has no idempotency key, so a request without an answer is not repeated here. */
export const createMsg91Sender = (http: HttpClient, templateIds: Record<Sms['template'], string>): SmsSender => ({
  async send({ to, template, values }) {
    const answer = await http.request<{ type?: string } | null>({ method: 'POST', path: '/api/v5/flow', body: { template_id: templateIds[template], recipients: [{ mobiles: to.replace('+', ''), ...values }] } });
    if (answer?.type === 'error') throw new Error('MSG91 refused the message'); // an error can arrive with status 200
  },
});

/**
 * Uses the next provider if one fails. After NO ANSWER the message may already
 * be on its way: a second login code is fine, a second advertisement is not.
 */
export const createFallbackSender = (senders: readonly SmsSender[], { evenIfUnknown }: { evenIfUnknown: boolean }): SmsSender => ({
  async send(sms) {
    let last: unknown;
    for (const sender of senders) {
      try { return await sender.send(sms); } catch (error) {
        last = error;
        const surelyNotSent = error instanceof CircuitOpenError || (error instanceof HttpError && error.status < 500);
        if (!surelyNotSent && !(evenIfUnknown && (error instanceof NoAnswerError || error instanceof HttpError))) throw error;
      }
    }
    throw last;
  },
});
