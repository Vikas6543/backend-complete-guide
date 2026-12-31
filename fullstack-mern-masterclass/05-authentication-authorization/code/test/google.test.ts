import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { totpCode } from '../src/auth/totp.ts';
import { ORIGIN, PASSWORD, startServer, type TestServer } from './helpers.ts';

// A small stand-in for Google that enforces PKCE like the real one.
interface Claims { sub: string; email: string; email_verified: boolean; hd?: string; nonce?: string; aud?: string }
let server: TestServer;
let claims: Claims;
let challenge = '';
const keys = await generateKeyPair('RS256');
const provider = createServer(async (req, res) => {
  const send = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (req.url === '/certs') return void send(200, { keys: [{ ...await exportJWK(keys.publicKey), kid: 'k1', alg: 'RS256' }] });
  let body = '';
  for await (const chunk of req) body += chunk;
  const verifier = new URLSearchParams(body).get('code_verifier') ?? '';
  if (createHash('sha256').update(verifier).digest('base64url') !== challenge) return void send(400, { error: 'invalid_grant' });
  const { aud = 'client', ...rest } = claims;
  send(200, { id_token: await new SignJWT({ ...rest }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer('https://fake-google').setAudience(aud).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey) });
});
before(async () => {
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  server = await startServer();
});
after(async () => { provider.closeAllConnections(); provider.close(); await server.stop(); });

async function context() {
  const base = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
  const ctx = await server.context(
    { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'https://api.shop.example/v1/auth/google/callback' },
    { googleEndpoints: { issuer: 'https://fake-google', tokenUrl: `${base}/token`, jwksUrl: `${base}/certs` } },
  );
  const login = async (profile: Claims, change: { state?: string; cookie?: string } = {}) => {
    const start = await request(ctx.app).get('/v1/auth/google').expect(302);
    const url = new URL(start.headers['location'] as string);
    challenge = url.searchParams.get('code_challenge') as string;
    claims = { nonce: url.searchParams.get('nonce') as string, ...profile };
    const cookie = change.cookie ?? String(start.headers['set-cookie']).split(';')[0] as string;
    return request(ctx.app).get('/v1/auth/google/callback').query({ code: 'abc', state: change.state ?? url.searchParams.get('state') }).set('cookie', cookie);
  };
  return { ...ctx, login };
}
const gmail: Claims = { sub: 'g1', email: 'asha@gmail.com', email_verified: true };

test('first login creates an account, the next one finds it by id', async () => {
  const { models, login } = await context();
  const res = await login(gmail);
  assert.equal(res.status, 302);
  assert.equal(res.headers['location'], `${ORIGIN}/`);
  assert.match(String(res.headers['set-cookie']), /__Secure-refresh=/);
  assert.equal((await login({ ...gmail, email: 'renamed@gmail.com' })).status, 302);
  assert.equal(await models.users.countDocuments(), 1);
});
test('state, nonce, audience and flow cookie are all enforced', async () => {
  const { models, login } = await context();
  assert.equal((await login(gmail, { state: 'forged' })).status, 401);
  assert.equal((await login(gmail, { cookie: 'x=1' })).status, 401);
  assert.equal((await login({ ...gmail, nonce: 'old' })).status, 401);
  assert.equal((await login({ ...gmail, aud: 'another-app' })).status, 401);
  assert.equal(await models.users.countDocuments(), 0);
});
test('an existing account is linked only when Google controls the address', async () => {
  const { models, login, signUp } = await context();
  const [a, b] = [await signUp('asha@gmail.com'), await signUp('ravi@company.example')];
  assert.equal((await login(gmail)).status, 302);
  assert.equal((await models.users.findById(a.id).lean())?.googleId, 'g1');
  assert.equal((await login({ sub: 'g2', email: b.email, email_verified: true })).status, 409);
  assert.equal((await login({ sub: 'g3', email: 'x@gmail.com', email_verified: false })).status, 403);
  assert.equal((await login({ sub: 'g4', email: b.email, email_verified: true, hd: 'company.example' })).status, 302);
});
test('Google does not bypass two-factor authentication', async () => {
  const { post, login, signUp, cookieOf } = await context();
  const user = await signUp('asha@gmail.com');
  const { secret } = (await post('/mfa/setup', { password: PASSWORD }, user.bearer)).body.data;
  await post('/mfa/enable', { code: totpCode(secret, Date.now()) }, user.bearer).expect(200);
  const res = await login(gmail);
  assert.match(res.headers['location'] as string, /\/login\/mfa#challenge=/);
  assert.equal(cookieOf(res), '');
});
