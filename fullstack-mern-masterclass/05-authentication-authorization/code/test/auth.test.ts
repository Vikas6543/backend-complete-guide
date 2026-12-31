import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { PASSWORD, startServer, type TestServer } from './helpers.ts';

let server: TestServer;
before(async () => { server = await startServer(); });
after(() => server.stop());
const NEW_PASSWORD = 'another long passphrase';

test('register, confirm, and the cookie has every protection', async () => {
  const { app, post, lastMail, signUp } = await server.context();
  const user = await signUp('asha@example.com');
  await request(app).get('/v1/users/me').set(user.bearer).expect(200);
  const res = await post('/login', { email: 'ASHA@example.com ', password: PASSWORD }).expect(200);
  const cookie = String(res.headers['set-cookie']);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/v1/auth']) assert.ok(cookie.includes(part), part);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.ok(!JSON.stringify(res.body).includes('argon2'));
  assert.ok(lastMail('asha@example.com'));
});
test('registering a known email looks the same from outside', async () => {
  const { post, signUp, lastMail } = await server.context();
  await signUp('asha@example.com');
  const res = await post('/register', { email: 'asha@example.com', name: 'X', password: NEW_PASSWORD }).expect(202);
  assert.match(res.body.data.registrationId, /^[\w-]{36}$/);
  assert.match(lastMail('asha@example.com')?.subject ?? '', /already have an account/);
  await post('/register/confirm', { registrationId: res.body.data.registrationId, code: '123456' }).expect(400);
});
test('an attacker cannot have a victim confirm the attacker\'s password', async () => {
  const { post, mails } = await server.context();
  const start = async (password: string) => {
    const { body } = await post('/register', { email: 'victim@example.com', name: 'V', password });
    return { id: body.data.registrationId as string, code: /\d{6}/.exec(mails.at(-1)?.text ?? '')?.[0] as string };
  };
  const victim = await start(PASSWORD);
  const attacker = await start('attacker chosen words');
  if (attacker.code !== victim.code) await post('/register/confirm', { registrationId: victim.id, code: attacker.code }).expect(400);
  await post('/register/confirm', { registrationId: victim.id, code: victim.code }).expect(200);
  await post('/login', { email: 'victim@example.com', password: 'attacker chosen words' }).expect(401);
  await post('/register/confirm', { registrationId: attacker.id, code: attacker.code }).expect(409);
});
test('a confirmation code allows five guesses, even in parallel', async () => {
  const { post, mails } = await server.context();
  const { body } = await post('/register', { email: 'a@example.com', name: 'A', password: PASSWORD });
  const code = /\d{6}/.exec(mails[0]?.text ?? '')?.[0] as string;
  const wrong = code === '000000' ? '000001' : '000000';
  await Promise.all(Array.from({ length: 8 }, () => post('/register/confirm', { registrationId: body.data.registrationId, code: wrong }).expect(400)));
  await post('/register/confirm', { registrationId: body.data.registrationId, code }).expect(400);
});
test('login failures are identical and limited per account', async () => {
  const { post, signUp } = await server.context();
  const { email } = await signUp();
  const wrong = await post('/login', { email, password: 'nope' }).expect(401);
  const unknown = await post('/login', { email: 'nobody@example.com', password: 'nope' }).expect(401);
  assert.equal(wrong.body.error.message, unknown.body.error.message);
  for (let i = 0; i < 9; i++) await post('/login', { email, password: 'nope' }).expect(401);
  await post('/login', { email, password: PASSWORD }).expect(429);
});
test('an operator object cannot be used as an email', async () => {
  const { post, signUp } = await server.context();
  await signUp();
  await post('/login', { email: { $ne: null }, password: PASSWORD }).expect(400);
});
test('refresh rotates; reusing an old token ends the session', async () => {
  const { app, post, models, cookieOf, signUp } = await server.context();
  const { cookie: first, bearer, id } = await signUp();
  const second = cookieOf(await post('/refresh', {}, { cookie: first }).expect(200));
  assert.notEqual(second, first);

  await post('/refresh', {}, { cookie: first }).expect(409); // within seconds: another tab
  const third = cookieOf(await post('/refresh', {}, { cookie: second }).expect(200));

  await models.refreshTokens.updateMany({ usedAt: { $ne: null } }, { $set: { usedAt: new Date(Date.now() - 60_000) } });
  await post('/refresh', {}, { cookie: first }).expect(401); // stolen copy
  await post('/refresh', {}, { cookie: third }).expect(401); // the newest one is dead too
  await request(app).get('/v1/users/me').set(bearer).expect(401);
  assert.equal(await models.events.countDocuments({ type: 'refresh_token_reuse', userId: id }), 1);
});
test('parallel refreshes give out exactly one new token', async () => {
  const { post, signUp } = await server.context();
  const { cookie } = await signUp();
  const statuses = (await Promise.all(Array.from({ length: 5 }, () => post('/refresh', {}, { cookie })))).map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 409, 409, 409, 409]);
});
test('tokens are not stored in readable form', async () => {
  const { models, signUp } = await server.context();
  const { cookie } = await signUp();
  const stored = JSON.stringify(await models.refreshTokens.find().lean());
  assert.ok(!stored.includes(cookie.split('=')[1] as string));
});
test('cookie routes refuse other origins', async () => {
  const { app, post, signUp } = await server.context();
  const { cookie } = await signUp();
  await post('/refresh', {}, { cookie, origin: 'https://evil.example' }).expect(403);
  await request(app).post('/v1/auth/logout').set({ cookie, 'sec-fetch-site': 'cross-site' }).expect(403);
  await post('/refresh', {}, { cookie }).expect(200);
});
test('sessions can be listed and ended, but only your own', async () => {
  const { app, post, cookieOf, signUp } = await server.context();
  const a = await signUp();
  const b = await signUp();
  const phone = cookieOf(await post('/login', { email: a.email, password: PASSWORD }, { 'user-agent': 'Phone' }));
  const list = (await request(app).get('/v1/auth/sessions').set(a.bearer).expect(200)).body.data as { id: string; current: boolean; userAgent: string }[];
  assert.equal(list.length, 2);
  const other = list.find((s) => !s.current)!;
  assert.equal(other.userAgent, 'Phone');
  await request(app).delete(`/v1/auth/sessions/${other.id}`).set(b.bearer).expect(404);
  await request(app).delete(`/v1/auth/sessions/${other.id}`).set(a.bearer).expect(204);
  await post('/refresh', {}, { cookie: phone }).expect(401);
  await request(app).get('/v1/users/me').set(a.bearer).expect(200);
});
test('logout and logout from all devices take effect at once', async () => {
  const { app, post, signUp } = await server.context();
  const a = await signUp();
  await post('/logout', {}, { cookie: a.cookie }).expect(204);
  await request(app).get('/v1/users/me').set(a.bearer).expect(401);

  const devices = await Promise.all([1, 2].map(async () => `Bearer ${(await post('/login', { email: a.email, password: PASSWORD })).body.data.accessToken}`));
  await post('/logout-all', {}, { authorization: devices[0]! }).expect(204);
  for (const authorization of devices) await request(app).get('/v1/users/me').set({ authorization }).expect(401);
  await post('/login', { email: a.email, password: PASSWORD }).expect(200);
});
test('password reset: single use, ends sessions, same answer for unknown emails', async () => {
  const { app, post, mails, lastMail, signUp } = await server.context();
  const user = await signUp();
  const known = await post('/password/forgot', { email: user.email }).expect(202);
  const before = mails.length;
  const unknown = await post('/password/forgot', { email: 'nobody@example.com' }).expect(202);
  assert.deepEqual(known.body, unknown.body);
  assert.equal(mails.length, before);

  const token = lastMail(user.email)?.text.split('#token=')[1] as string;
  await post('/password/reset', { token, password: 'password1234' }).expect(400); // weak: the link survives
  await post('/password/reset', { token, password: NEW_PASSWORD }).expect(204);
  await post('/password/reset', { token, password: NEW_PASSWORD }).expect(400);
  await request(app).get('/v1/users/me').set(user.bearer).expect(401);
  await post('/login', { email: user.email, password: PASSWORD }).expect(401);
  await post('/login', { email: user.email, password: NEW_PASSWORD }).expect(200);
});
test('changing the password keeps this device and ends the others', async () => {
  const { app, post, signUp } = await server.context();
  const a = await signUp();
  const other = `Bearer ${(await post('/login', { email: a.email, password: PASSWORD })).body.data.accessToken}`;
  await post('/password/change', { currentPassword: 'wrong', newPassword: NEW_PASSWORD }, a.bearer).expect(403);
  await post('/password/change', { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, a.bearer).expect(204);
  await request(app).get('/v1/users/me').set(a.bearer).expect(200);
  await request(app).get('/v1/users/me').set({ authorization: other }).expect(401);
  await post('/refresh', {}, { cookie: a.cookie }).expect(200);
});
test('email sending is limited per address', async () => {
  const { post, mails } = await server.context();
  for (let i = 0; i < 8; i++) await post('/register', { email: 'a@example.com', name: randomUUID(), password: PASSWORD }).expect(202);
  assert.equal(mails.length, 5);
});
