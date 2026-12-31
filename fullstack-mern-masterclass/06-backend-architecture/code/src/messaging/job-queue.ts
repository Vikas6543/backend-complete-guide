import { setTimeout as sleep } from 'node:timers/promises';

export interface Job<T> { id: string; data: T; attempts: number }
export interface QueueOptions { maxAttempts: number; backoffMs: number; concurrency: number }
/** Throw this for errors that will never succeed, to skip the retries. */
export class PermanentError extends Error {}

/**
 * Shows the ideas behind a job queue: retries, backoff, a limit on parallel
 * work, and a dead-letter list. Jobs are lost on restart. Use BullMQ (Module 7).
 */
export class JobQueue<T> {
  readonly #waiting: Job<T>[] = [];
  readonly #seen = new Set<string>();
  readonly #handler: (job: Job<T>) => Promise<void>;
  readonly #options: QueueOptions;
  #active = 0;
  #idle: (() => void)[] = [];
  readonly dead: { job: Job<T>; error: string }[] = [];

  constructor(handler: (job: Job<T>) => Promise<void>, options: QueueOptions) { this.#handler = handler; this.#options = options; }

  /** Adding the same id again does nothing. */
  add(id: string, data: T): void {
    if (this.#seen.has(id)) return;
    this.#seen.add(id);
    this.#waiting.push({ id, data, attempts: 0 });
    this.#run();
  }
  /** Resolves when there is nothing left to do. */
  async drained(): Promise<void> {
    if (this.#active === 0 && this.#waiting.length === 0) return;
    await new Promise<void>((resolve) => this.#idle.push(resolve));
  }
  #run(): void {
    while (this.#active < this.#options.concurrency) {
      const job = this.#waiting.shift();
      if (!job) break;
      this.#active++;
      void this.#work(job).finally(() => {
        this.#active--;
        this.#run();
        if (this.#active === 0 && this.#waiting.length === 0) for (const done of this.#idle.splice(0)) done();
      });
    }
  }
  async #work(job: Job<T>): Promise<void> {
    for (;;) {
      job.attempts++;
      try {
        return await this.#handler(job);
      } catch (error) {
        if (error instanceof PermanentError || job.attempts >= this.#options.maxAttempts) {
          this.dead.push({ job, error: (error as Error).message }); // a person must look at these
          return;
        }
        await sleep(this.#options.backoffMs * 2 ** (job.attempts - 1));
      }
    }
  }
}
