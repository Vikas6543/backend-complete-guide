// node --test examples/02-test-doubles.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

interface Mailer { send(to: string, text: string): Promise<void> }
interface Users { emailOf(id: string): Promise<string | null> }

async function notify(users: Users, mailer: Mailer, userId: string, text: string): Promise<boolean> {
  const email = await users.emailOf(userId);
  if (email === null) return false;
  await mailer.send(email, text);
  return true;
}

test('dummy and stub: fixed answers, no questions asked', async () => {
  const stub: Users = { emailOf: async () => null };
  const dummy: Mailer = { send: () => assert.fail('must not be used') };
  assert.equal(await notify(stub, dummy, 'u1', 'hi'), false);
});
test('spy or mock: records how it was called', async (t) => {
  const send = t.mock.fn<Mailer['send']>(async () => {});
  await notify({ emailOf: async () => 'asha@example.com' }, { send }, 'u1', 'hi');
  assert.deepEqual(send.mock.calls.map((c) => c.arguments), [['asha@example.com', 'hi']]);
});
test('fake: really works, only simpler', async () => {
  const inbox: string[] = [];
  const fakeMailer: Mailer = { send: async (to, text) => { inbox.push(`${to}: ${text}`); } };
  const people = new Map([['u1', 'asha@example.com']]);
  const fakeUsers: Users = { emailOf: async (id) => people.get(id) ?? null };
  await notify(fakeUsers, fakeMailer, 'u1', 'one');
  await notify(fakeUsers, fakeMailer, 'u2', 'two');
  assert.deepEqual(inbox, ['asha@example.com: one']);
});
