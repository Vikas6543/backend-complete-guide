// Ships ready-made binaries. The "argon2" package may need a C++ compiler on Windows.
import { hash, verify } from '@node-rs/argon2';
import { newToken } from './crypto.ts';

// Argon2id is this library's default algorithm. Memory cost makes guessing on graphics cards expensive.
// Tune on production hardware and keep the settings in the hash itself.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

const dummyHash = hashPassword(newToken());

/**
 * Without a stored hash, still do the same amount of work. Otherwise a fast
 * answer would reveal that an email has no account.
 */
export async function verifyPassword(stored: string | null | undefined, password: string): Promise<boolean> {
  const matches = await verify(stored ?? await dummyHash, password);
  return matches && Boolean(stored);
}
/** The settings are written in the hash, so older and weaker ones can be recognised. */
export const needsRehash = (stored: string): boolean =>
  !stored.startsWith(`$argon2id$v=19$m=${OPTIONS.memoryCost},t=${OPTIONS.timeCost},p=${OPTIONS.parallelism}$`);

// A real service checks a large list of leaked passwords. See the theory notes.
const COMMON = new Set(['password1234', '123456789012', 'qwertyuiop12', 'letmeinletmein', 'iloveyou1234']);
export function passwordProblem(password: string, email: string): string | null {
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'This password is too common';
  if (new Set(lower).size < 5) return 'This password is too repetitive';
  const name = email.split('@')[0] ?? '';
  if (name.length >= 4 && lower.includes(name)) return 'The password must not contain your email name';
  return null;
}
