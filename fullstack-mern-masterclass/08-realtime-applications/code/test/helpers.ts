import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

export async function until(done: () => boolean | Promise<boolean>, what: string, ms = 6_000): Promise<void> {
  const limit = Date.now() + ms;
  while (!(await done())) { assert.ok(Date.now() < limit, `took too long: ${what}`); await sleep(10); }
}
