// node --test --watch examples/04-tdd-password.test.ts
// The result of the steps in theory.md, Lesson 9. Delete the function and build it again yourself.
import assert from 'node:assert/strict';
import { test } from 'node:test';

type Problem = 'TOO_SHORT' | 'TOO_COMMON' | 'CONTAINS_EMAIL_NAME';
const COMMON = new Set(['password1234', '123456789012', 'qwertyuiop12']);

function checkPassword(password: string, email: string): Problem | null {
  const lower = password.toLowerCase();
  if ([...password].length < 12) return 'TOO_SHORT';
  if (COMMON.has(lower)) return 'TOO_COMMON';
  const name = email.split('@')[0]!.toLowerCase();
  return name.length >= 4 && lower.includes(name) ? 'CONTAINS_EMAIL_NAME' : null;
}

for (const [name, password, email, expected] of [
  ['11 characters are too few', 'abcdefghijk', 'asha@example.com', 'TOO_SHORT'],
  ['12 characters are enough', 'abcdefghijkl', 'asha@example.com', null],
  ['an emoji is one character, not two', '😀'.repeat(11), 'asha@example.com', 'TOO_SHORT'],
  ['common passwords, in any case', 'PassWord1234', 'asha@example.com', 'TOO_COMMON'],
  ['the name from the email address', 'Asha-loves-tea', 'asha@example.com', 'CONTAINS_EMAIL_NAME'],
  ['a very short name is ignored', 'correct horse al', 'al@example.com', null],
] as const) test(name, () => { assert.equal(checkPassword(password, email), expected); });
