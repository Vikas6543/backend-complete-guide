import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';

export interface OrderEmail { orderId: string }
/** `key` lets the email provider ignore a repeated request. */
export interface Mailer { send(mail: { to: string; subject: string; key: string }): Promise<void> }
export class InvalidAddressError extends Error {}

export interface EmailQueueOptions { connection: Redis; prefix: string; backoffMs?: number }

export function createEmailQueue({ connection, prefix, backoffMs = 1_000 }: EmailQueueOptions) {
  const queue = new Queue<OrderEmail>('order-emails', {
    connection,
    prefix,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: backoffMs, jitter: 0.5 },
      removeOnComplete: { age: 24 * 3600, count: 1_000 }, // otherwise Redis fills up
      removeOnFail: { age: 14 * 24 * 3600 },              // keep failures: a person must look
    },
  });
  return {
    queue,
    /** Adding the same order twice creates one job, while the first one is still stored. */
    async orderConfirmed(orderId: string): Promise<void> {
      await queue.add('order-confirmed', { orderId }, { jobId: `order-confirmed-${orderId}` });
    },
    /** One schedule for the whole system, however many servers call this at startup. */
    async scheduleDailyReport(pattern = '0 7 * * *'): Promise<void> {
      await queue.upsertJobScheduler('daily-report', { pattern, tz: 'Asia/Kolkata' }, { name: 'daily-report', data: { orderId: '' } });
    },
  };
}

export interface EmailWorkerOptions {
  connection: Redis; prefix: string; mailer: Mailer; concurrency?: number;
  findOrder: (orderId: string) => Promise<{ email: string } | null>;
  /** Called when a job has failed for good. Connect it to an alert. */
  onDead: (jobId: string, reason: string) => void;
  onError: (error: Error) => void;
}
export function createEmailWorker(options: EmailWorkerOptions): Worker<OrderEmail> {
  const worker = new Worker<OrderEmail>('order-emails', async (job) => {
    if (job.name !== 'order-confirmed') throw new UnrecoverableError(`Unknown job: ${job.name}`);
    // The job holds only an ID. Load the current data now.
    const order = await options.findOrder(job.data.orderId);
    if (!order) throw new UnrecoverableError(`Order ${job.data.orderId} does not exist`);
    try {
      await options.mailer.send({ to: order.email, subject: `Order ${job.data.orderId} is confirmed`, key: job.id! });
    } catch (error) {
      if (error instanceof InvalidAddressError) throw new UnrecoverableError(error.message); // retrying cannot help
      throw error;
    }
  }, { connection: options.connection, prefix: options.prefix, concurrency: options.concurrency ?? 5 });

  worker.on('failed', (job, error) => {
    if (!job) return;
    if (error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1)) options.onDead(job.id!, error.message);
  });
  worker.on('error', options.onError); // required: an unhandled "error" event stops the process
  return worker;
}
