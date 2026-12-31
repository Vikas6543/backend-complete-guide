import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { totpCode } from '../src/auth/totp.ts';
import { PASSWORD, startServer, type TestServer } from './helpers.ts';

let server: TestServer;
before(async () => { server = await startServer(); });
after(() => server.stop());

async function withMfa() {
  const ctx = await server.context();
  const user = await ctx.signUp();
  await ctx.post('/mfa/setup', { password: 'wrong' }, user.bearer).expect(403);
  const { secret } = (await ctx.post('/mfa/setup', { password: PASSWORD }, user.bearer).expect(200)).body.data as { secret: string };
  const { recoveryCodes } = (await ctx.post('/mfa/enable', { code: totpCode(secret, Date.now()) }, user.bearer).expect(200)).body.data as { recoveryCodes: string[] };
  const challenge = async () => {
    const res = await ctx.post('/login', { email: user.email, password: PASSWORD }).expect(200);
    assert.equal(res.body.data.accessToken, undefined);
    assert.equal(ctx.cookieOf(res), '');
    return res.body.data.challenge as string;
  };
  return { ...ctx, user, secret, recoveryCodes, challenge };
}
test('login needs the second factor, and a code works once', async () => {
  const { post, secret, challenge } = await withMfa();
  const code = totpCode(secret, Date.now() + 30_000); // the next step; the current one was used to enable
  const first = await challenge();
  const res = await post('/login/mfa', { challenge: first, code }).expect(200);
  assert.ok(res.body.data.accessToken);
  await post('/login/mfa', { challenge: first, code }).expect(401);
  await post('/login/mfa', { challenge: await challenge(), code }).expect(400); // replayed
});
test('a recovery code works once', async () => {
  const { post, recoveryCodes, challenge } = await withMfa();
  const code = recoveryCodes[0] as string;
  await post('/login/mfa', { challenge: await challenge(), code }).expect(200);
  await post('/login/mfa', { challenge: await challenge(), code }).expect(400);
});
test('new challenges do not give more guesses', async () => {
  const { post, recoveryCodes, challenge } = await withMfa();
  const wrong = 'x'.repeat(16);
  for (let round = 0; round < 2; round++) {
    const c = await challenge();
    for (let i = 0; i < 5; i++) {
      const { status } = await post('/login/mfa', { challenge: c, code: wrong });
      assert.ok(status === 400 || status === 429);
    }
    await post('/login/mfa', { challenge: c, code: wrong }).expect(401); // challenge used up
  }
  await post('/login/mfa', { challenge: await challenge(), code: recoveryCodes[0] }).expect(429);
});
test('the secret is encrypted, and turning it off needs both factors', async () => {
  const { post, models, user, secret, recoveryCodes } = await withMfa();
  assert.ok(!JSON.stringify(await models.users.find().lean()).includes(secret));
  await post('/mfa/disable', { password: PASSWORD, code: '000000' }, user.bearer).expect(400);
  await post('/mfa/disable', { password: 'wrong', code: recoveryCodes[0] }, user.bearer).expect(403);
  await post('/mfa/disable', { password: PASSWORD, code: recoveryCodes[0] }, user.bearer).expect(204);
  assert.ok((await post('/login', { email: user.email, password: PASSWORD })).body.data.accessToken);
});
