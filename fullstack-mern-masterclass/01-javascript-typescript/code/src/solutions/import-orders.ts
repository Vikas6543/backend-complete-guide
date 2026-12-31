import type { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { z } from 'zod';

const RowSchema = z.object({
  sku: z.string().trim().min(3).max(40),
  // z.coerce.number() alone would turn an empty cell into 0
  quantity: z.string().trim().regex(/^\d+$/, 'must be a whole number').transform(Number).pipe(z.number().min(1).max(100)),
});
export type OrderRow = z.infer<typeof RowSchema>;

export interface ImportSummary {
  imported: number;
  rejected: number;
  /** Only the first few, so a bad file cannot fill the heap. */
  sampleErrors: Array<{ line: number; message: string }>;
}
export interface ImportOptions { batchSize?: number; maxSampleErrors?: number; signal?: AbortSignal }

/**
 * Streams a "sku,quantity" CSV into `saveBatch`. Awaiting each batch is what
 * creates backpressure: nothing more is read while the database is busy.
 * Splits on commas only, so quoted CSV fields are not supported.
 */
export async function importOrders(
  source: Readable,
  saveBatch: (rows: OrderRow[]) => Promise<void>,
  { batchSize = 500, maxSampleErrors = 20, signal }: ImportOptions = {},
): Promise<ImportSummary> {
  const summary: ImportSummary = { imported: 0, rejected: 0, sampleErrors: [] };
  let batch: OrderRow[] = [];
  let lineNumber = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    const rows = batch;
    batch = [];
    await saveBatch(rows);
    summary.imported += rows.length;
  };

  const lines = createInterface({ input: source, crlfDelay: Infinity });
  // readline does not forward errors from its input, so race against them.
  const sourceFailed = new Promise<never>((_, reject) => source.once('error', reject));
  const consume = async () => {
    for await (const line of lines) {
      signal?.throwIfAborted();
      lineNumber++;
      if (lineNumber === 1) {
        if (line.trim() !== 'sku,quantity') throw new Error('Expected header: sku,quantity');
        continue;
      }
      if (line.trim() === '') continue;
      const [sku, quantity, ...extra] = line.split(',');
      const parsed = RowSchema.safeParse({ sku, quantity });
      if (parsed.success && extra.length === 0) {
        batch.push(parsed.data);
        if (batch.length >= batchSize) await flush();
      } else {
        summary.rejected++;
        if (summary.sampleErrors.length < maxSampleErrors) {
          const issue = parsed.success ? undefined : parsed.error.issues[0];
          summary.sampleErrors.push({
            line: lineNumber,
            message: issue ? `${issue.path.join('.')}: ${issue.message}` : 'too many columns',
          });
        }
      }
    }
    await flush();
  };
  try {
    await Promise.race([consume(), sourceFailed]);
    return summary;
  } finally {
    lines.close();
    source.destroy();
  }
}
