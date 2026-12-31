import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResendMailer, orderPaidEmail } from '../src/messaging/email.ts';
import { createFallbackSender, createMsg91Sender, normalizeIndianMobile, type SmsSender } from '../src/messaging/sms.ts';
import { HttpClient, HttpError, NoAnswerError } from '../src/resilience/http-client.ts';
import { serve } from './helpers.ts';

test('email: user input is escaped, and repeats carry the same key', async () => {
  const email = orderPaidEmail({ id: 'o1', customerName: '<b>Asha</b>', totalPaise: 12_345_600 }, 'asha@example.com');
  assert.ok(!email.html.includes('<b>') && email.text.includes('1,23,456.00'));
  const keys: unknown[] = [];
  const url = await serve((req, res) => { keys.push(req.headers['idempotency-key']); res.writeHead(keys.length === 1 ? 500 : 200).end('{"id":"1"}'); });
  await createResendMailer(new HttpClient({ baseUrl: url, baseMs: 1 }), 'shop@example.com').send(email);
  assert.deepEqual(keys, ['order-paid/o1', 'order-paid/o1']);
});
test('phone numbers', () => {
  for (const same of ['98765 43210', '+91-98765-43210', '09876543210', '919876543210']) assert.equal(normalizeIndianMobile(same), '+919876543210');
  for (const wrong of ['12345', '1234567890', '+1 415 555 0100', '98765432101']) assert.equal(normalizeIndianMobile(wrong), null);
});
test('sms: request format, no repeat without an answer, errors with status 200', async () => {
  const bodies: string[] = [];
  let mode = 'ok';
  const url = await serve(async (req, res) => { let b = ''; for await (const c of req) b += c; bodies.push(b); if (mode === 'lost') req.socket.destroy(); else res.end(JSON.stringify({ type: mode === 'ok' ? 'success' : 'error' })); });
  const sender = createMsg91Sender(new HttpClient({ baseUrl: url, baseMs: 1 }), { 'login-code': 't1', 'order-shipped': 't2' });
  const sms = { to: '+919876543210', template: 'login-code', values: { code: '123456' } } as const;
  await sender.send(sms);
  assert.deepEqual(JSON.parse(bodies[0]!), { template_id: 't1', recipients: [{ mobiles: '919876543210', code: '123456' }] });
  mode = 'refused';
  await assert.rejects(sender.send(sms), /refused/);
  mode = 'lost';
  await assert.rejects(sender.send(sms), NoAnswerError);
  assert.equal(bodies.length, 3);
});
test('fallback: only if the first one surely did not send, or if twice is acceptable', async () => {
  const sms = { to: '+919876543210', template: 'login-code', values: {} } as const;
  const run = async (error: Error, evenIfUnknown: boolean) => {
    let second = false;
    const senders: SmsSender[] = [{ send: async () => { throw error; } }, { send: async () => { second = true; } }];
    await createFallbackSender(senders, { evenIfUnknown }).send(sms).catch(() => {});
    return second;
  };
  assert.deepEqual([await run(new HttpError(401, null), false), await run(new NoAnswerError(), false), await run(new NoAnswerError(), true)], [true, false, true]);
});
