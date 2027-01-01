export class WaitTimeoutError extends Error {}

/** Asks again and again until the answer is yes. Here to practise tests with a fake clock. */
export async function waitUntil(check: () => Promise<boolean>, { everyMs, timeoutMs }: { everyMs: number; timeoutMs: number }): Promise<void> {
  const giveUpAt = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() + everyMs > giveUpAt) throw new WaitTimeoutError(`Not done after ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}
