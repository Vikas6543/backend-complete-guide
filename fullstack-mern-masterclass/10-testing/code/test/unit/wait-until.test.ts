import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitUntil, WaitTimeoutError } from '../../src/orders/wait-until.ts';

describe('waitUntil', () => {
  // One minute of waiting, tested in milliseconds.
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('stops as soon as the answer is yes', async () => {
    const check = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    const done = waitUntil(check, { everyMs: 1_000, timeoutMs: 60_000 });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(check).toHaveBeenCalledTimes(3);
  });
  it('gives up in the end', async () => {
    const check = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
    const result = waitUntil(check, { everyMs: 1_000, timeoutMs: 60_000 }).catch((e: unknown) => e); // attach the handler before time moves
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await result).toBeInstanceOf(WaitTimeoutError);
    expect(check).toHaveBeenCalledTimes(61);
  });
});
