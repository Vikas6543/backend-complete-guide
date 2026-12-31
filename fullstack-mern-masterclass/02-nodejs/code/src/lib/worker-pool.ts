import { Worker } from 'node:worker_threads';

interface Task<I, O> { input: I; resolve: (value: O) => void; reject: (error: Error) => void }

/**
 * A small fixed-size pool. Starting a worker is expensive, so they are reused.
 * The queue is bounded: refusing work early beats running out of memory.
 */
export class WorkerPool<I, O> {
  readonly #file: URL;
  readonly #maxQueue: number;
  readonly #idle: Worker[] = [];
  readonly #busy = new Map<Worker, Task<I, O>>();
  readonly #queue: Task<I, O>[] = [];
  #closed = false;

  constructor(file: URL, size: number, maxQueue = 100) {
    this.#file = file;
    this.#maxQueue = maxQueue;
    for (let i = 0; i < size; i++) this.#idle.push(this.#start());
  }

  run(input: I): Promise<O> {
    if (this.#closed) return Promise.reject(new Error('Pool is closed'));
    if (this.#idle.length === 0 && this.#queue.length >= this.#maxQueue) {
      return Promise.reject(new Error('Pool queue is full'));
    }
    return new Promise<O>((resolve, reject) => {
      this.#queue.push({ input, resolve, reject });
      this.#next();
    });
  }

  async close(): Promise<void> {
    this.#closed = true;
    const error = new Error('Pool is closed');
    for (const task of this.#queue.splice(0)) task.reject(error);
    const workers = [...this.#idle, ...this.#busy.keys()];
    for (const task of this.#busy.values()) task.reject(error);
    this.#busy.clear();
    this.#idle.length = 0;
    await Promise.all(workers.map((w) => w.terminate()));
  }

  #start(): Worker {
    const worker = new Worker(this.#file, { execArgv: [] });
    let failure: Error | undefined;
    worker.on('message', (output: O) => {
      const task = this.#busy.get(worker);
      this.#busy.delete(worker);
      this.#idle.push(worker);
      task?.resolve(output);
      this.#next();
    });
    worker.on('error', (error: unknown) => { failure = error instanceof Error ? error : new Error(String(error)); });
    // An uncaught error ends the worker. Fail its task and replace it, but only
    // if it was working, so a file that cannot load does not restart forever.
    worker.on('exit', (code) => {
      if (this.#closed) return;
      const task = this.#busy.get(worker);
      this.#busy.delete(worker);
      const index = this.#idle.indexOf(worker);
      if (index !== -1) this.#idle.splice(index, 1);
      if (!task) return;
      this.#idle.push(this.#start());
      task.reject(failure ?? new Error(`Worker exited with code ${code}`));
      this.#next();
    });
    return worker;
  }

  #next(): void {
    if (this.#idle.length === 0) return;
    const task = this.#queue.shift();
    if (!task) return;
    const worker = this.#idle.pop() as Worker;
    this.#busy.set(worker, task);
    worker.postMessage(task.input);
  }
}
