import { Bulkhead } from './bulkhead.ts';
import { CircuitBreaker, CircuitOpenError, type BreakerState } from './circuit-breaker.ts';
import { retry, RetryBudget } from './retry.ts';

/** The service answered with an error. We know that it refused. */
export class HttpError extends Error {
  readonly status: number; readonly body: unknown; readonly retryAfterMs: number | undefined;
  constructor(status: number, body: unknown, retryAfterMs?: number) { super(`HTTP ${status}`); this.status = status; this.body = body; this.retryAfterMs = retryAfterMs; }
}
/** No answer. The service may have done the work, or not. This is the difficult case. */
export class NoAnswerError extends Error {}

export interface HttpClientOptions {
  baseUrl: string; headers?: Record<string, string>;
  /** Per attempt. */
  timeoutMs?: number; attempts?: number; baseMs?: number; maxParallel?: number;
  breaker?: { window: number; threshold: number; openMs: number };
  onBreakerChange?: (state: BreakerState) => void;
}
export interface HttpRequest {
  method?: 'GET' | 'POST' | 'DELETE'; path: string; body?: unknown; headers?: Record<string, string>;
  /** Is it harmless if this happens twice? Default: only for GET and DELETE. */
  repeatable?: boolean;
}
const isTrouble = (error: unknown): boolean => error instanceof NoAnswerError || (error instanceof HttpError && (error.status >= 500 || error.status === 429));

/** One client per external service: limit, retry, circuit breaker and timeout, from the outside in. */
export class HttpClient {
  readonly #o: HttpClientOptions;
  readonly #breaker: CircuitBreaker;
  readonly #bulkhead: Bulkhead;
  readonly #budget = new RetryBudget();
  constructor(options: HttpClientOptions) {
    this.#o = options;
    this.#breaker = new CircuitBreaker({
      ...(options.breaker ?? { window: 20, threshold: 0.5, openMs: 10_000 }), isFailure: isTrouble,
      ...(options.onBreakerChange && { onChange: options.onBreakerChange }),
    });
    this.#bulkhead = new Bulkhead(options.maxParallel ?? 20, 100);
  }
  get state(): BreakerState { return this.#breaker.state; }

  request<T>(request: HttpRequest): Promise<T> {
    const repeatable = request.repeatable ?? request.method !== 'POST';
    return this.#bulkhead.run(() => retry(() => this.#breaker.run(() => this.#once<T>(request)), {
      attempts: this.#o.attempts ?? 3, baseMs: this.#o.baseMs ?? 200, maxMs: 5_000, budget: this.#budget,
      // 429 means "refused, come back later", so it is always safe to repeat.
      isRetryable: (e) => !(e instanceof CircuitOpenError) && isTrouble(e) && (repeatable || (e instanceof HttpError && e.status === 429)),
      retryAfterMs: (e) => (e instanceof HttpError ? e.retryAfterMs : undefined),
    }));
  }
  async #once<T>({ method = 'GET', path, body, headers }: HttpRequest): Promise<T> {
    let response: Response, text: string;
    try {
      response = await fetch(new URL(path, this.#o.baseUrl), {
        method,
        headers: { accept: 'application/json', ...(body !== undefined && { 'content-type': 'application/json' }), ...this.#o.headers, ...headers },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        redirect: 'error', // do not carry our secret headers to another place
        signal: AbortSignal.timeout(this.#o.timeoutMs ?? 5_000),
      });
      text = await response.text();
    } catch (cause) {
      throw new NoAnswerError(`No answer from ${new URL(this.#o.baseUrl).host}`, { cause });
    }
    let data: unknown = text;
    try { data = text === '' ? null : JSON.parse(text); } catch { /* keep the text, often an HTML error page */ }
    if (response.ok) return data as T;
    const seconds = Number(response.headers.get('retry-after') ?? NaN);
    throw new HttpError(response.status, data, Number.isFinite(seconds) ? seconds * 1000 : undefined);
  }
}
