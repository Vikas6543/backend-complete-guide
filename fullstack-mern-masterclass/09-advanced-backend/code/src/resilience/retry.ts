import { setTimeout as sleep } from 'node:timers/promises';

export interface RetryOptions {
  attempts: number;
  baseMs: number;
  maxMs: number;
  isRetryable: (error: unknown) => boolean;
  /** How long the other side asked us to wait, if it did. */
  retryAfterMs?: (error: unknown) => number | undefined;
  budget?: RetryBudget;
}

/**
 * Exponential backoff with "full jitter": a random time between 0 and the
 * limit. Without the randomness, all clients would come back together.
 */
export async function retry<T>(work: (attempt: number) => Promise<T>, o: RetryOptions): Promise<T> {
  o.budget?.request();
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (attempt >= o.attempts || !o.isRetryable(error)) throw error;
      const asked = o.retryAfterMs?.(error) ?? 0;
      if (asked > o.maxMs) throw error; // longer than our caller will wait
      if (o.budget && !o.budget.mayRetry()) throw error;
      await sleep(Math.max(asked, Math.random() * Math.min(o.maxMs, o.baseMs * 2 ** (attempt - 1))));
    }
  }
}

/**
 * Limits retries for the whole process, to about 10% of all requests. When a
 * service is down, everybody retrying would triple the load on it.
 */
export class RetryBudget {
  #tokens: number;
  readonly #max: number;
  readonly #perRequest: number;
  constructor(max = 10, perRequest = 0.1) { this.#tokens = max; this.#max = max; this.#perRequest = perRequest; }
  request(): void { this.#tokens = Math.min(this.#max, this.#tokens + this.#perRequest); }
  mayRetry(): boolean { if (this.#tokens < 1) return false; this.#tokens--; return true; }
}
