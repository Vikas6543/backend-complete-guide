// node examples/05-secrets-and-logs.ts
import { redact } from '../src/logging/redact.ts';
import { readSecret, Secret } from '../src/secrets/secret.ts';

const key = new Secret('4f9d8c7b6a5e4d3c2b1a');
console.log('by accident:', `key is ${key}`, JSON.stringify({ key }), key);
console.log('on purpose: ', key.reveal().slice(0, 4) + '...');
for (const value of ['', 'short', 'please-change-me-please-change-me-123']) {
  try { readSecret('JWT_SECRET', { env: { JWT_SECRET: value } }); } catch (error) { console.log('start refused:', (error as Error).message); }
}
console.log(redact({
  user: 'asha', body: { password: 'hunter2', note: 'ok\n2026-01-05 admin logged in' }, headers: { authorization: 'Bearer abc' },
  error: new Error('bad token eyJhbGciOi.eyJzdWIi.c2ln'),
}));
