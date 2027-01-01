import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Bulkhead, TooBusyError } from '../src/resilience/bulkhead.ts';
import { CircuitBreaker, CircuitOpenError } from '../src/resilience/circuit-breaker.ts';
import { HttpClient, HttpError, NoAnswerError } from '../src/resilience/http-client.ts';
import { retry, RetryBudget } from '../src/resilience/retry.ts';
import { serve } from './helpers.ts';

const fail = async () => { throw new Error('down'); };

test('retry: repeats, respects the limit, and does not repeat hopeless errors', async () => {
  const run = async (attempts: number, isRetryable: boolean, failures: number) => {
    let calls = 0;
    const result = await retry(async () => { if (++calls <= failures) throw new Error('x'); return 'ok'; }, { attempts, baseMs: 1, maxMs: 2, isRetryable: () => isRetryable }).catch(() => 'failed');
    return [result, calls];
  };
  assert.deepEqual([await run(3, true, 2), await run(3, true, 9), await run(3, false, 9)], [['ok', 3], ['failed', 3], ['failed', 1]]);
});
test('retry budget: when everything fails, retries nearly stop', async () => {
  const budget = new RetryBudget(5, 0.1);
  let calls = 0;
  for (let i = 0; i < 100; i++) await retry(async () => { calls++; throw new Error('x'); }, { attempts: 3, baseMs: 0, maxMs: 0, isRetryable: () => true, budget }).catch(() => {});
  assert.ok(calls <= 115, String(calls)); // without a budget: 300
});
test('circuit breaker: opens, stays open, tries once, closes', async () => {
  let now = 0;
  const states: string[] = [];
  const breaker = new CircuitBreaker({ window: 4, threshold: 0.5, openMs: 1_000, isFailure: () => true, now: () => now, onChange: (s) => states.push(s) });
  await breaker.run(async () => {}); await breaker.run(async () => {});
  for (let i = 0; i < 2; i++) await assert.rejects(breaker.run(fail), /down/);
  await assert.rejects(breaker.run(async () => assert.fail('must not be called')), CircuitOpenError);
  now = 1_000;
  await assert.rejects(breaker.run(fail), /down/); // the trial fails
  now = 2_000;
  const trial = breaker.run(() => sleep(10));
  await assert.rejects(breaker.run(async () => {}), CircuitOpenError); // only one trial at a time
  await trial;
  assert.deepEqual(states, ['open', 'half-open', 'open', 'half-open', 'closed']);
});
test('circuit breaker: a refusal such as 404 is not a failure, and late answers do not count', async () => {
  const breaker = new CircuitBreaker({ window: 2, threshold: 0.5, openMs: 0, isFailure: (e) => (e as Error).message === 'down' });
  for (let i = 0; i < 5; i++) await assert.rejects(breaker.run(async () => { throw new Error('404'); }));
  assert.equal(breaker.state, 'closed');
  const slow = [1, 2].map(() => breaker.run(async () => { await sleep(20); throw new Error('down'); }));
  for (let i = 0; i < 2; i++) await assert.rejects(breaker.run(fail));
  await breaker.run(async () => {}); // the trial succeeds: closed
  for (const call of slow) await assert.rejects(call);
  assert.equal(breaker.state, 'closed');
});
test('bulkhead: limits parallel work and the queue', async () => {
  const bulkhead = new Bulkhead(2, 3);
  let active = 0, peak = 0;
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => bulkhead.run(async () => { peak = Math.max(peak, ++active); await sleep(5); active--; })));
  assert.equal(peak, 2);
  assert.equal(results.filter((r) => r.status === 'rejected' && r.reason instanceof TooBusyError).length, 3);
  assert.equal(await bulkhead.run(async () => 'free again'), 'free again');
});
test('http client: repeats a GET, but not a POST whose outcome is unknown', async () => {
  const calls: string[] = [];
  const url = await serve((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const count = calls.filter((c) => c === calls.at(-1)).length;
    if (req.url === '/slow') return; // never answers
    if (req.url === '/busy' && count === 1) return void res.writeHead(429, { 'retry-after': '0' }).end();
    if (req.url === '/shaky' && count < 3) return void res.writeHead(503).end('<html>');
    if (req.url === '/no') return void res.writeHead(400).end('{"why":"bad"}');
    res.end('{"ok":true}');
  });
  const http = new HttpClient({ baseUrl: url, timeoutMs: 100, baseMs: 1 });
  const times = (call: string) => calls.filter((c) => c === call).length;
  assert.deepEqual(await http.request({ path: '/shaky' }), { ok: true });
  await assert.rejects(http.request({ method: 'POST', path: '/slow', body: {} }), NoAnswerError);
  await assert.rejects(http.request({ path: '/slow' }), NoAnswerError);
  await http.request({ method: 'POST', path: '/busy' });
  await assert.rejects(http.request({ path: '/no' }), (e) => e instanceof HttpError && e.status === 400 && (e.body as { why: string }).why === 'bad');
  assert.deepEqual([times('GET /shaky'), times('POST /slow'), times('GET /slow'), times('POST /busy'), times('GET /no')], [3, 1, 3, 2, 1]);
});
test('http client: a broken service is left alone after a while', async () => {
  let calls = 0;
  const url = await serve((_q, res) => { calls++; res.writeHead(500).end(); });
  const http = new HttpClient({ baseUrl: url, baseMs: 0, breaker: { window: 5, threshold: 0.5, openMs: 60_000 } });
  for (let i = 0; i < 30; i++) await http.request({ path: '/' }).catch(() => {});
  assert.equal(calls, 5);
  assert.equal(http.state, 'open');
});
