import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { SignJWT, UnsecuredJWT } from 'jose';
import { AccessTokens } from '../src/auth/access-token.ts';
import { DataProtector } from '../src/auth/crypto.ts';
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from '../src/auth/passwords.ts';
import { base32Decode, base32Encode, matchTotp, totpCode } from '../src/auth/totp.ts';

test('TOTP matches the RFC 6238 test vectors', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  for (const [seconds, code] of [[59, '94287082'], [1111111109, '07081804'], [1234567890, '89005924'], [20000000000, '65353130']] as const) {
    assert.equal(totpCode(secret, seconds * 1000, 8), code);
  }
  assert.equal(base32Decode(secret).toString(), '12345678901234567890');
  const now = 1_700_000_000_000;
  assert.ok(matchTotp(secret, totpCode(secret, now - 30_000), now));
  assert.equal(matchTotp(secret, totpCode(secret, now - 90_000), now), null);
});
test('passwords: salted, verified, upgradable', async () => {
  const [a, b] = [await hashPassword('same words here'), await hashPassword('same words here')];
  assert.notEqual(a, b);
  assert.ok(await verifyPassword(a, 'same words here'));
  assert.equal(await verifyPassword(null, 'anything'), false);
  assert.equal(needsRehash(a), false);
  assert.equal(needsRehash(a.replace('m=19456', 'm=4096')), true);
  assert.ok(passwordProblem('ashakumar-2026!', 'ashakumar@example.com'));
  assert.equal(passwordProblem('correct horse battery', 'asha@example.com'), null);
});
test('encryption detects changes and a different owner', () => {
  const p = new DataProtector(randomBytes(32));
  const value = p.encrypt('secret', 'user-1');
  assert.equal(p.decrypt(value, 'user-1'), 'secret');
  assert.throws(() => p.decrypt(value, 'user-2'));
  assert.throws(() => p.decrypt(value.slice(0, -2) + (value.endsWith('AA') ? 'BB' : 'AA'), 'user-1'));
});
test('access tokens: wrong key, no signature, expired and wrong audience are refused', async () => {
  const key = randomBytes(32);
  const tokens = new AccessTokens(key);
  const auth = { userId: 'u', sessionId: 's', role: 'admin' } as const;
  assert.deepEqual(await tokens.verify(await tokens.sign(auth)), auth);
  const forge = (aud: string, exp: string, k = key) => new SignJWT({ sid: 's', role: 'admin' }).setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setSubject('u').setIssuer('shop-api').setAudience(aud).setExpirationTime(exp).sign(k);
  await tokens.verify(await forge('shop-web', '1m'));
  const bad = [
    await forge('shop-web', '1m', randomBytes(32)), await forge('shop-web', '-1m'), await forge('other', '1m'),
    new UnsecuredJWT({ sid: 's', role: 'admin' }).setSubject('u').setIssuer('shop-api').setAudience('shop-web').setExpirationTime('1m').encode(),
  ];
  for (const token of bad) await assert.rejects(tokens.verify(token), { code: 'UNAUTHENTICATED' });
});
