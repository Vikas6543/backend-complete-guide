import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;
const mac = (secret: string, timestamp: string, rawBody: string) => createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();

/** The time is part of the signed text, so an old message cannot be given a new time. */
export function signWebhook(secret: string, rawBody: string, nowMs = Date.now()): string {
  const timestamp = String(Math.floor(nowMs / 1000));
  return `t=${timestamp},v1=${mac(secret, timestamp, rawBody).toString('hex')}`;
}
/** `rawBody` must be the exact bytes received. Parsed and re-created JSON can differ. */
export function verifyWebhook(secret: string, rawBody: string, header: string, nowMs = Date.now()): boolean {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header);
  if (!match) return false;
  const [, timestamp, signature] = match as unknown as [string, string, string];
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), mac(secret, timestamp, rawBody));
}

export type WebhookResult = 'invalid' | 'duplicate' | 'accepted';
/** Verify, remember the id, queue the work, and answer quickly. */
export function createWebhookReceiver(secret: string, enqueue: (id: string, event: { id: string; type: string }) => void) {
  const seen = new Set<string>(); // in production: a unique index
  return (rawBody: string, signature: string): WebhookResult => {
    if (!verifyWebhook(secret, rawBody, signature)) return 'invalid';
    const event = JSON.parse(rawBody) as { id: string; type: string };
    if (seen.has(event.id)) return 'duplicate';
    enqueue(event.id, event); // if this throws, the id is not remembered and the sender retries
    seen.add(event.id);
    return 'accepted';
  };
}
